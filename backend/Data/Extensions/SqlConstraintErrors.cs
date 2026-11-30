using Alafe.Api.Services;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Data.Extensions;

internal static class SqlConstraintErrors
{
    // Lista explícita: ni los nombres desconocidos ni los CHECK se traducen a 409.
    private static readonly HashSet<string> UniqueConstraints = new(StringComparer.Ordinal)
    {
        "UQ_Roles_Propietario_Nombre", "UQ_EtiquetasCliente_Propietario_Nombre",
        "UQ_Agendas_Propietario_Nombre", "UQ_Usuarios_Correo",
        "UQ_Usuarios_TitularPorPropietario", "PK_RolPermisos", "PK_UsuarioAgendas",
        "PK_ClienteEtiquetas", "PK_ConfiguracionPropietario", "PK_AgendaHorariosDefault"
    };

    private static readonly HashSet<string> ForeignKeys = new(StringComparer.Ordinal)
    {
        "FK_Usuarios_Roles", "FK_RolPermisos_Roles", "FK_RolPermisos_Permisos",
        "FK_UsuarioAgendas_Usuarios", "FK_UsuarioAgendas_Agendas",
        "FK_ClienteEtiquetas_Clientes", "FK_ClienteEtiquetas_EtiquetasCliente",
        "FK_Eventos_Clientes_Tenant", "FK_Eventos_Agendas_Tenant",
        "FK_Eventos_Monedas", "FK_Eventos_AnticipoMonedas",
        "FK_Movimientos_Eventos_Tenant", "FK_Movimientos_Agendas_Tenant",
        "FK_Movimientos_Monedas", "FK_Agendas_Monedas", "FK_ConfProp_Monedas",
        "FK_AgendaHorariosDefault_Agendas"
    };

    internal static ConflictException? Translate(DbUpdateException exception)
    {
        for (Exception? inner = exception.InnerException; inner is not null; inner = inner.InnerException)
        {
            if (inner is not SqlException sql) continue;
            foreach (SqlError error in sql.Errors)
            {
                if (error.Number is 2601 or 2627 && ContainsKnownName(error.Message, UniqueConstraints))
                    return new ConflictException("Ya existe un registro con esos datos únicos.", "SQL_UNIQUE_CONFLICT");
                if (error.Number == 547 && ContainsKnownName(error.Message, ForeignKeys))
                    return new ConflictException("La operación entra en conflicto con un registro relacionado.", "SQL_FOREIGN_KEY_CONFLICT");
            }
        }
        return null;
    }

    private static bool ContainsKnownName(string message, HashSet<string> names) =>
        names.Any(name => message.Contains($"'{name}'", StringComparison.Ordinal) ||
                          message.Contains($"\"{name}\"", StringComparison.Ordinal));
}
