# Arquitectura, Reglas de Negocio y Diseño de Base de Datos: Eventos y Movimientos (ALAFE)

> **Propósito:** Documentación técnica y funcional de referencia para el dominio de reservas (`Eventos`) y trazabilidad financiera (`Movimientos`) en el sistema SaaS multi-tenant **ALAFE**. Está estructurada con nombres explícitos de tablas, restricciones, servicios, endpoints y componentes para facilitar su indexación en grafos de conocimiento (Graphify) y mantener alineados backend, base de datos y frontend.

---

## 1. Contexto Técnico y Principios Transversales

* **Stack:** ASP.NET Core Web API (.NET 10), Entity Framework Core, SQL Server, React + TypeScript + Vite (`pnpm`).
* **Aislamiento Multi-Tenant:** Toda entidad operativa incluye `PropietarioId`. Ninguna consulta, creación, actualización o anulación puede ejecutarse sin filtrar y validar el `PropietarioId` derivado del contexto autenticado (JWT).
* **Evolución de esquema sin migraciones de EF Core:** La base de datos se versiona exclusivamente mediante scripts SQL aditivos e idempotentes en `backend/Data/Scripts/`:
  * `004_Eventos.sql` — Esquema base de `dbo.Eventos`.
  * `004b_Eventos_FinEfectivo.sql` — Extensión aditiva para horas extra enteras y ocupación real (`FinEfectivoLocal`, `OcupacionFinUtc`).
  * `005_Movimientos.sql` — Libro mayor financiero (`dbo.Movimientos`) y backfill idempotente de anticipos existentes.
* **Compatibilidad de scripts SQL (DBeaver / SSMS):** Para evitar cortes de sentencia en clientes que dividen por `;`, los scripts no deben colocar `GO` dentro de bloques `IF ... ELSE` y deben usar bloques independientes `IF OBJECT_ID(...) IS NULL BEGIN ... END` o `IF NOT EXISTS (...) BEGIN ... END` separados por `GO` únicamente a nivel superior.
* **Manejo de tiempo multi-región (IANA + UTC + DST):**
  * Cada evento persiste su `ZonaHorariaIana` (heredada de la agenda) para soportar operación multi-región y cambios de horario de verano (DST).
  * Las columnas sufijadas con `Local` (`InicioLocal`, `FinLocal`, `FinEfectivoLocal`, `DecoracionInicioLocal`, `FechaPagoLocal`) representan tiempo de calendario sin zona (`DateTimeKind.Unspecified`) y **no** deben usar `UtcDateTimeConverter`.
  * Las columnas sufijadas con `Utc` (`FechaInicioUtc`, `FechaFinUtc`, `OcupacionInicioUtc`, `OcupacionFinUtc`, `FechaPagoUtc`, `FechaRegistroUtc`, `AnuladoEnUtc`, `CanceladoEnUtc`) almacenan instantes físicos en UTC y sí usan `UtcDateTimeConverter`.
  * En frontend (`dateUtils.ts`), cualquier cálculo o formateo sobre fechas locales debe hacerse leyendo componentes de calendario (`YYYY, MM, DD, HH, mm`) o aritmética pura en UTC (`Date.UTC` + `getUTC*`), evitando `new Date(isoLocal)` o `toLocaleTimeString` en la zona del navegador para prevenir desfases (ej. `-6 h`).
* **Concurrencia dual (Pesimista + Optimista):**
  * **Bloqueo transaccional (`sp_getapplock`):** serializa operaciones críticas sobre la misma agenda (traslapes de horario) o sobre el mismo evento (cálculo de saldos en movimientos) dentro de la misma `IDbContextTransaction` y conexión de EF Core.
  * **Control optimista (`ROWVERSION`):** `Eventos.RowVersion` y `Movimientos.RowVersion` protegen contra ediciones simultáneas devolviendo `409 CONCURRENCY_CONFLICT`.
* **Autorización (RBAC):** El módulo de Movimientos reutiliza los permisos existentes de eventos para mantener coherencia operativa:
  * `eventos.consultar` → consultar eventos e historial de movimientos.
  * `eventos.editar` → registrar pagos, registrar devoluciones y anular movimientos.

---

## 2. Módulo de Eventos (`dbo.Eventos`)

### 2.1 Reglas de negocio principales

1. **Cliente obligatorio:** Todo evento debe estar asociado a un cliente activo (`ClienteId NOT NULL`) del mismo `PropietarioId` para asegurar trazabilidad comercial y operativa.
2. **Intervalos semiabiertos `[Inicio, Fin)`:** Dos eventos contiguos (ej. uno termina a las `10:00 p.m.` y otro inicia a las `10:00 p.m.`) **no** se traslapan. La colisión se evalúa con la condición estricta:
   $$\text{OcupacionInicioUtc}_{A} < \text{OcupacionFinUtc}_{B} \quad \land \quad \text{OcupacionFinUtc}_{A} > \text{OcupacionInicioUtc}_{B}$$
3. **Decoración opcional:** Si `TieneDecoracion = 1`, el horario de montaje (`DecoracionInicioLocal` / `DecoracionInicioUtc`) puede adelantar el inicio efectivo de ocupación (`OcupacionInicioUtc`) para bloquear empalmes previos al evento.
4. **Visibilidad de metadatos:** `Titulo` (nombre editable libremente, prellenado con el valor por defecto de la agenda solo al crear) y `Notas` forman parte de `EventoResumenDto` para mostrarse directamente en el calendario y panel de vista previa sin llamadas adicionales.

### 2.2 Máquina de estados de reserva vs. asignación automática

Los estados del evento describen el **estado de la reserva**, nunca el estado del cobro:

| Estado | Significado operativo | Regla de asignación y transición |
| :--- | :--- | :--- |
| `Pendiente` | Fecha apartada en calendario (ocupa horario si la agenda bloquea traslapes), en espera de formalización. | **Caso de uso principal:** un familiar o conocido aparta la fecha pero aún no entrega anticipo. Se asigna automáticamente al crear con `Anticipo == 0`. |
| `Confirmado` | Reserva en firme. | **Automático** al crear con `Anticipo > 0`. También transiciona automáticamente desde `Pendiente` al registrar el primer `Pago` en `Movimientos`. Solo puede crearse confirmado con `Anticipo == 0` si la agenda tiene `ExigirAnticipoParaConfirmar = 0` y el usuario activa explícitamente la confirmación sin anticipo. |
| `Cancelado` | Reserva inactiva; libera el horario para nuevas reservas. | Requiere motivo de cancelación. Puede reactivarse validando nuevamente traslapes bajo `sp_getapplock`. No acepta nuevos pagos, pero sí permite **Devoluciones** si tiene `MontoPagado > 0`. |

### 2.3 Horas extra y ocupación efectiva (`FinEfectivoLocal` / `OcupacionFinUtc`)

Cuando un cliente solicita tiempo adicional (antes o durante el evento), el sistema debe extender la ocupación y el cobro **sin destruir el contrato original**:

* **Restricción a horas enteras:** `HorasExtra` solo admite enteros no negativos (`0, 1, 2, ...`). Valores decimales o negativos son rechazados en frontend y en backend (`422 HORAS_EXTRA_INVALIDAS`) y respaldados por el constraint `CK_Eventos_HorasExtra_Enteras`.
* **Conservación del rango contratado:** `InicioLocal`, `FinLocal` y `FechaFinUtc` **nunca** se sobrescriben al sumar horas extra; representan el paquete base contratado.
* **Cálculo DST-safe en servidor (`EventoTimeZoneHelper`):**
  * Si `HorasExtra == 0`: `OcupacionFinUtc = FechaFinUtc` y `FinEfectivoLocal = FinLocal`.
  * Si `HorasExtra > 0`: se suman las horas físicas exactas sobre UTC (`OcupacionFinUtc = FechaFinUtc.AddHours((int)HorasExtra)`) y se reconvierte a `ZonaHorariaIana` para obtener `FinEfectivoLocal`. Esto garantiza exactitud incluso si las horas extra cruzan un cambio de horario DST.
* **Protección de traslapes extendidos:**
  * `Create`, `Update` y `Reactivar` validan traslapes contra `[OcupacionInicioUtc, OcupacionFinUtc)` bajo `sp_getapplock`.
  * En `Update`, el bloqueo y la revalidación de traslapes se ejecutan **también** cuando cambia `HorasExtra` aunque no cambien `InicioLocal` ni `FinLocal`.
  * Un evento de `4:00 p.m. – 11:00 p.m.` con `+2 h extra` bloquea hasta la `1:00 a.m.` del día siguiente e impide agendar otro evento a las `11:30 p.m.` (y viceversa: impide agregar horas extra si existe un evento posterior).
* **Visibilidad en cruce de medianoche:** `GetEventosAsync` filtra rangos usando `OcupacionInicioUtc < hastaUtc && OcupacionFinUtc > desdeUtc`, y el calendario mensual proyecta días ocupados hasta `FinEfectivoLocal`.

### 2.4 Justificación del diseño de base de datos (`dbo.Eventos`)

| Elemento en BD | Justificación arquitectónica |
| :--- | :--- |
| Separación `FinLocal` vs. `FinEfectivoLocal` | Evita perder el horario originalmente contratado al extender un evento y permite mostrar en UI ambos datos (`base 10:00 p.m. → finaliza 11:00 p.m.`). |
| Columnas `OcupacionInicioUtc` y `OcupacionFinUtc` persistidas | Permite resolver consultas de rango mensual y detección de traslapes mediante comparaciones directas sobre UTC indexado, sin cálculos de zona horaria ni `DATEADD` por fila en SQL Server. |
| `CK_Eventos_HorasExtra_Enteras` (`HorasExtra >= 0 AND HorasExtra = FLOOR(HorasExtra)`) | Impone la regla de horas enteras directamente en el motor conservando la columna `DECIMAL(5,2)` existente sin romper compatibilidad de esquema. |
| `CK_Eventos_FinEfectivo` | Garantiza invariante de integridad: con `0` horas extra el fin efectivo iguala al fin original; con `> 0` horas extra debe ser estrictamente mayor. |
| `IX_Eventos_Agenda_Ocupacion` en `(AgendaId, OcupacionInicioUtc) INCLUDE (FechaFinUtc, OcupacionFinUtc, Estado, PropietarioId)` | Índice cubierto diseñado específicamente para las consultas de calendario y la verificación rápida de traslapes dentro del lock de agenda, evitando *key lookups*. |
| `MontoPagado` almacenado en `Eventos` | Actúa como caché materializada sincronizada atómicamente con `dbo.Movimientos`, permitiendo listar calendarios y saldos en `GET /api/eventos` con una sola lectura sin subconsultas agregadas por evento. |

---

## 3. Módulo de Movimientos y Flujo de Pagos (`dbo.Movimientos`)

### 3.1 Patrón arquitectónico: Libro Mayor (Ledger) Inmutable

Sobrescribir el campo `Anticipo` o `MontoPagado` al editar un evento destruye la auditoría financiera (no se sabe quién cobró, cuándo ingresó cada abono ni cuánto entró en efectivo frente a transferencia). Para resolverlo:

* **Fuente de verdad:** Cada ingreso o egreso real de dinero se persiste como una fila inmutable en `dbo.Movimientos`.
* **Sin borrado físico (`DELETE`):** Los errores de captura se corrigen mediante **anulación lógica** (`Anulado = 1`), conservando el registro original, el usuario que anuló, la fecha UTC de anulación y el motivo obligatorio.
* **Sincronización atómica:** Toda operación en `Movimientos` (alta o anulación) y el anticipo inicial al crear un evento recalculan `Eventos.MontoPagado` dentro de la misma transacción SQL:
  $$\text{Eventos.MontoPagado} = \sum_{\text{Pago activo}} \text{MontoEquivalente} - \sum_{\text{Devolucion activa}} \text{MontoEquivalente}$$
* **Separación de responsabilidades en edición:**
  * **Crear evento:** si `AnticipoMonto > 0`, inserta atómicamente el `Evento` y su **Movimiento #1** (`Tipo = 'Pago'`, `Concepto = 'Anticipo'`, con su `MetodoPago`, `Referencia` y `FechaPagoLocal`).
  * **Editar evento:** `UpdateAsync` **no** modifica `MontoPagado` ni `AnticipoMonto`. Solo ajusta horario, horas extra, costos, cliente o notas; todo movimiento de dinero ocurre en `Movimientos`.

### 3.2 Estado de reserva vs. Estado financiero derivado

El estado financiero no se guarda como columna manual para evitar desincronizaciones; se deriva siempre de `MontoTotal` y `MontoPagado`:

* **Sin pagos:** `MontoPagado == 0`
* **Abono parcial:** `0 < MontoPagado < MontoTotal`
* **Liquidado:** `MontoTotal > 0` y `MontoPagado == MontoTotal` (`SaldoPendiente == 0`)

### 3.3 Clasificación, multimoneda y doble fecha (Operación vs. Auditoría)

1. **Clasificación estricta:**
   * `Tipo`: `'Pago'` | `'Devolucion'`
   * `Concepto`: `'Anticipo'` | `'Abono'` | `'Liquidacion'` | `'HorasExtra'` | `'Devolucion'`
   * Coherencia exigida por BD (`CK_Movimientos_TipoConcepto`): un movimiento de tipo `'Devolucion'` solo puede tener concepto `'Devolucion'`, y un `'Pago'` nunca puede tener concepto `'Devolucion'`.
   * `MetodoPago`: `'Efectivo'` | `'Transferencia'` — obligatorio desde el anticipo inicial para permitir cortes de caja y conciliación bancaria.
2. **Soporte multimoneda:**
   * Cada movimiento guarda `MonedaCodigo`, `MontoOriginal`, `TipoCambio` y `MontoEquivalente` (expresado en la moneda de la agenda).
   * Si `MonedaCodigo == Evento.MonedaCodigo`, el backend fuerza `TipoCambio = 1.0000` y `MontoEquivalente = MontoOriginal`.
   * Si difiere, exige `TipoCambio > 0` y redondea `MontoEquivalente = Math.Round(MontoOriginal * TipoCambio, 2, MidpointRounding.AwayFromZero)`.
3. **Doble fecha (Operación vs. Auditoría):**
   * **`FechaPagoLocal` + `FechaPagoUtc` (Cuándo ocurrió el pago):** por defecto toma el instante actual en la zona horaria del evento, pero puede modificarse al capturar un pago ocurrido en un día anterior (ej. transferencia recibida en fin de semana y capturada al día siguiente). Se valida que su fecha calendario no sea futura respecto a "hoy" en la zona del evento (`422 FECHA_PAGO_FUTURA`) y se valida DST igual que en eventos.
   * **`FechaRegistroUtc` (Cuándo se capturó en el sistema):** asignada exclusivamente por el servidor (`DateTime.UtcNow` / `SYSUTCDATETIME()`), inmutable. Permite detectar capturas extemporáneas sin alterar la fecha contable real del ingreso.

### 3.4 Reglas de integridad y protección contable

* **Pago sobre evento cancelado:** prohibido (`422 EVENTO_CANCELADO_NO_ACEPTA_PAGOS`).
* **Sobre-pago:** un pago no puede superar el saldo pendiente (`MontoPagado + MontoEquivalente <= MontoTotal`; error `422 MONTO_EXCEDE_SALDO`).
* **Devoluciones:** permitidas en eventos activos o cancelados siempre que `MontoEquivalente <= MontoPagado` (`422 DEVOLUCION_EXCEDE_PAGADO`).
* **Reducción de costo por debajo de lo cobrado:** si al editar un evento el nuevo `MontoTotal < MontoPagado`, `EventoService.UpdateAsync` rechaza la operación (`422 TOTAL_MENOR_A_PAGADO`) exigiendo registrar primero una devolución por la diferencia.
* **Integridad al anular un movimiento:**
  * Si anular un pago deja el saldo pagado `< 0` (por ejemplo, si ya se había devuelto ese dinero) → `422 ANULACION_SALDO_NEGATIVO`.
  * Si anular una devolución hace que `MontoPagado > MontoTotal` → `422 ANULACION_EXCEDE_TOTAL`.
  * Si anular un pago deja un evento `Confirmado` con `MontoPagado == 0` y la agenda exige anticipo (`ExigirAnticipoParaConfirmar == true`), el evento regresa a `Pendiente`.
* **Protección contra borrado físico del evento:** `EventoService.DeleteAsync` rechaza con `409 EVENTO_CON_PAGOS` si `MontoPagado > 0` **o** si existe cualquier fila en `dbo.Movimientos` asociada al evento (incluso anulada), garantizando trazabilidad contable completa. En ese caso el flujo correcto es cancelar el evento.

### 3.5 Flujo completo de caso de uso real (Liquidado + Horas extra)

1. **Reserva inicial:** Se agenda evento `4:00 p.m. – 11:00 p.m.` por `$3,000` con anticipo de `$700` por `Transferencia`.
   * Se crea `Evento` (`Estado = Confirmado`, `MontoTotal = 3000`, `MontoPagado = 700`) + **Movimiento #1** (`Pago / Anticipo / Transferencia / $700`).
2. **Liquidación previa:** El cliente paga `$2,300` en `Efectivo`.
   * Se registra **Movimiento #2** (`Pago / Liquidacion / Efectivo / $2,300`). `MontoPagado` sube a `$3,000`; estado financiero pasa a **Liquidado** (`Saldo = $0`).
3. **Solicitud de tiempo extra durante el evento:** Se agregan `+2 h extra` a `$400/h`.
   * `EventoService.UpdateAsync` adquiere `sp_getapplock` de agenda, valida que `11:00 p.m. – 1:00 a.m.` no choque con otro evento, conserva `InicioLocal/FinLocal`, actualiza `FinEfectivoLocal = día siguiente 1:00 a.m.`, sube `MontoTotal` a `$3,800` y deja `MontoPagado = $3,000` intacto.
   * El indicador financiero reabre automáticamente un **Saldo pendiente de `$800.00`**.
4. **Cobro del tiempo extra:** Se registra **Movimiento #3** (`Pago / HorasExtra / Efectivo / $800`).
   * El saldo vuelve a `$0.00` (**Liquidado**), preservando los 3 movimientos con fecha de pago, fecha de captura, método y usuario responsable.

### 3.6 Justificación del diseño de base de datos (`dbo.Movimientos`)

| Elemento en BD | Justificación arquitectónica |
| :--- | :--- |
| `PropietarioId` y `AgendaId` redundantes junto a `EventoId` | Evitan `JOIN` innecesarios contra `Eventos` en futuras consultas de reportes y cortes de caja por agenda/propietario, reforzando el aislamiento multi-tenant en índices. |
| `MontoOriginal`, `TipoCambio`, `MontoEquivalente` | Preserva el recibo exacto en la divisa entregada por el cliente (ej. USD) mientras consolida los totales en la moneda base de la agenda (ej. MXN) sin depender de tipos de cambio históricos externos. |
| `FechaPagoLocal`, `FechaPagoUtc` y `FechaRegistroUtc` | Desacopla la fecha contable del pago de la fecha de captura en el sistema para auditoría real sin comprometer reportes diarios ni manejo DST. |
| `CK_Movimientos_Anulacion` | Garantiza consistencia total en la anulación lógica: o todos los metadatos de anulación son `NULL` (`Anulado = 0`), o todos están presentes (`Anulado = 1`). |
| `IX_Movimientos_Propietario_Evento` en `(PropietarioId, EventoId, Anulado, FechaPagoUtc DESC)` | Acelera la carga del historial en `EventPaymentsDialog` y el recálculo atómico de `MontoPagado`. |
| `IX_Movimientos_Propietario_Agenda_FechaPago` con `INCLUDE (Tipo, MetodoPago, MontoEquivalente, Anulado)` | Índice cubierto preparado desde el inicio para el futuro módulo de **Reportes / Corte de caja** (agrupación de ingresos/devoluciones por `Efectivo` vs. `Transferencia` por rango de fechas). |
| Backfill idempotente en `005_Movimientos.sql` | Migra eventos existentes con `MontoPagado > 0` sin historial previo creando su Movimiento #1 (`Anticipo`) con validación matemática exacta (`MontoEquivalente = e.MontoPagado`), evitando descuadres al activar el libro mayor. |
| Lock `evento_mov:{propietarioId}:{eventoId}` vía `sp_getapplock` | Serializa pagos, devoluciones y anulaciones concurrentes sobre el mismo evento evitando sobre-pagos o saldos inconsistentes bajo peticiones simultáneas. |

---

## 4. Contratos API y Catálogo de Errores (`ProblemDetails`)

### 4.1 Endpoints de Movimientos (`MovimientosController`)

| Método y ruta | Permiso RBAC | Descripción |
| :--- | :--- | :--- |
| `GET /api/eventos/{eventoId}/movimientos` | `eventos.consultar` | Devuelve resumen del evento (`EventoMovimientosResponseDto`) y lista de movimientos ordenados por `FechaPagoUtc DESC, Id DESC`. |
| `POST /api/eventos/{eventoId}/movimientos` | `eventos.editar` | Registra un `Pago` o `Devolucion`, sincroniza `Eventos.MontoPagado` (y `Estado` si pasa de `Pendiente` a `Confirmado`) y retorna el resumen actualizado. |
| `POST /api/eventos/{eventoId}/movimientos/{movimientoId}/anular` | `eventos.editar` | Anula lógicamente un movimiento con motivo obligatorio, recalcula `Eventos.MontoPagado` y retorna el resumen actualizado. |

### 4.2 Códigos de error de negocio estandarizados

| Código (`code`) | HTTP | Módulo | Condición que lo dispara |
| :--- | :---: | :--- | :--- |
| `EVENTO_TRASLAPE` | 409 | Eventos | Colisión de `[OcupacionInicioUtc, OcupacionFinUtc)` con otro evento activo (incluye `finEfectivoLocal` y `horasExtra` en `meta`). |
| `CONCURRENCY_CONFLICT` | 409 | Eventos / Movimientos | `RowVersion` desactualizado por modificación concurrente. |
| `EVENTO_CON_PAGOS` | 409 | Eventos | Intento de eliminar físicamente un evento con `MontoPagado > 0` o con historial en `Movimientos`. |
| `HORA_LOCAL_AMBIGUA` | 422 | Eventos / Movimientos | Hora local duplicada por transición DST; requiere preferencia `"Antes"` o `"Despues"`. |
| `HORA_LOCAL_INEXISTENTE` | 422 | Eventos / Movimientos | Hora local inexistente por salto adelante en cambio de horario DST. |
| `HORAS_EXTRA_INVALIDAS` | 422 | Eventos | `HorasExtra` negativa o con fracción decimal. |
| `TOTAL_MENOR_A_PAGADO` | 422 | Eventos | Edición intenta bajar `MontoTotal` por debajo de `MontoPagado`. |
| `EVENTO_CANCELADO_NO_ACEPTA_PAGOS` | 422 | Movimientos | Intento de registrar un `Pago` en un evento `Cancelado`. |
| `MONTO_EXCEDE_SALDO` | 422 | Movimientos | Pago excede `SaldoPendiente` (devuelve `saldoPendiente` en `meta`). |
| `DEVOLUCION_EXCEDE_PAGADO` | 422 | Movimientos | Devolución excede `MontoPagado`. |
| `FECHA_PAGO_FUTURA` | 422 | Movimientos | Fecha calendario de `FechaPagoLocal` posterior a "hoy" en la zona horaria del evento. |
| `MOVIMIENTO_YA_ANULADO` | 422 | Movimientos | Intento de anular un movimiento previamente anulado. |
| `ANULACION_SALDO_NEGATIVO` | 422 | Movimientos | Anular un pago dejaría `MontoPagado < 0`. |
| `ANULACION_EXCEDE_TOTAL` | 422 | Movimientos | Anular una devolución dejaría `MontoPagado > MontoTotal`. |

---

## 5. Lineamientos UX/UI (Frontend)

### 5.1 `EventComposer` (Crear / Editar evento)
* **Layout eficiente en 2 columnas (desktop):** Reserva, Cliente y Notas a la izquierda; tarjeta financiera consolidada a la derecha.
* **Estado automático:** se elimina el selector ambiguo de estado. Se muestra insignia en vivo (`Confirmado · Con anticipo` o `Pendiente · Apartado sin anticipo`), reservando un switch discreto `"Confirmar reserva sin anticipo"` únicamente cuando `Anticipo == 0` y la agenda no exige anticipo.
* **Controles numéricos limpios:**
  * Campos de dinero (`Costo base`, `Costo / hora extra`, `Anticipo`, `Tipo de cambio`) sin flechas/spinners (`type="text"`, `inputMode="decimal"`).
  * `Horas extra` con stepper dedicado `− / +` de incremento entero (`1` en `1`), mínimo `0`.
* **Feedback de tiempo extra:** al agregar horas extra, `Inicio` y `Fin` no cambian; la pill muestra `Duración · X h (+Y h extra)` y un callout compacto debajo del horario indica exactamente la hora (y fecha si cruza medianoche) de término efectivo.
* **Cliente con estados mutuamente excluyentes:** combobox buscador unificado; al abrir `+ Nuevo cliente` se oculta el buscador/tarjeta actual y al guardar se selecciona automáticamente el cliente creado y se cierra el mini-formulario.
* **Transición a Movimientos:**
  * En **Crear**, si `Anticipo > 0`, se captura método (`Efectivo` | `Transferencia`) y referencia opcional.
  * En **Editar**, el monto pagado pasa a ser de **solo lectura** con acceso directo a `EventPaymentsDialog`.

### 5.2 `AgendaPage` (Calendario y tarjeta de vista previa)
* **Escala legible:** tipografía cómoda (`13px–20px`), `tabular-nums` en importes y resumen financiero separado en 3 columnas (**Total**, **Pagado**, **Saldo**) con blindaje contra `$NaN`.
* **Información completa en vista previa:** muestra horario original, badge de horas extra (`+N h extra · termina HH:mm`), decoración, evento especial, cliente y bloque destacado para `Notas`.
* **Acciones consistentes:** botones de igual altura/estilo; si `Eliminar` responde `EVENTO_CON_PAGOS`, redirige `EventActionDialog` directamente al flujo de **Cancelar**.

### 5.3 `EventPaymentsDialog` (Diálogo de pagos, devoluciones y trazabilidad)
* **Cabecera financiera:** muestra `Total`, `Pagado` y `Saldo pendiente` (o badge `Liquidado`) en tiempo real.
* **Captura ágil:** pestañas `Registrar pago` y `Devolución`, atajo de 1 clic **`Liquidar saldo`**, botones segmentados **`Efectivo` | `Transferencia`**, concepto autoseleccionado (`Abono`, `Liquidación`, `Horas extra`), referencia opcional y selector de **Fecha de pago** (hoy por defecto) + **Hora**.
* **Línea de tiempo con auditoría limpia:** lista todos los movimientos desde el `Anticipo`, con método, monto, usuario y botón `Anular` (pide motivo inline). Si la fecha de pago y la fecha de registro caen el mismo día se muestra una sola fecha; si difieren de día, se resalta explícitamente `Pagado: ... · Capturado: ...`. Los anulados permanecen visibles atenuados con su motivo.

---

## 6. Mapa de Artefactos y Relaciones (Referencia para Graphify)

| Dominio | Script SQL | Tabla BD | Modelo / Config EF | Servicio / Helper | Controller | Frontend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Eventos** | `004_Eventos.sql`, `004b_Eventos_FinEfectivo.sql` | `dbo.Eventos` | `Evento`, `EventoConfiguration`, `UtcTimestampConfigurations` | `EventoService`, `IEventoService`, `EventoTimeZoneHelper` | `EventosController` | `features/eventos/*`, `EventComposer.tsx`, `EventActionDialog.tsx`, `AgendaPage.tsx` |
| **Movimientos** | `005_Movimientos.sql` | `dbo.Movimientos` | `Movimiento`, `MovimientoConfiguration`, `UtcTimestampConfigurations` | `MovimientoService`, `IMovimientoService`, `EventoTimeZoneHelper` | `MovimientosController` | `features/movimientos/*`, `EventPaymentsDialog.tsx`, `EventComposer.tsx`, `AgendaPage.tsx` |
| **Clientes (relación)** | Scripts de Clientes | `dbo.Clientes` | `Cliente` | `ClienteService` | `ClientesController` | Combobox + alta rápida en `EventComposer.tsx` |