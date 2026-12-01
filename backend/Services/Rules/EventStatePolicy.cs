using Alafe.Api.Models;

namespace Alafe.Api.Services.Rules;

internal static class EventStatePolicy
{
    internal static string InitialState(bool requiresAdvance, decimal paid) =>
        !requiresAdvance || paid > 0 ? Evento.Confirmado : Evento.Pendiente;

    internal static void ValidateState(string state)
    {
        if (state is not (Evento.Pendiente or Evento.Confirmado))
            throw new UnprocessableEntityException("El estado inicial no es válido.", "ESTADO_EVENTO_INVALIDO");
    }

    internal static void EnsureCanConfirm(Agenda agenda, string state, decimal paid)
    {
        if (state == Evento.Confirmado && agenda.ExigirAnticipoParaConfirmar && paid <= 0)
            throw new UnprocessableEntityException("Se requiere anticipo para confirmar este evento.", "ANTICIPO_REQUERIDO_PARA_CONFIRMAR");
    }

    internal static void EnsureTransition(string state, string destination)
    {
        if (destination == Evento.Confirmado && state != Evento.Pendiente ||
            destination == Evento.Cancelado && state is not (Evento.Pendiente or Evento.Confirmado)) throw StateConflict();
    }

    internal static void EnsureReactivation(string state)
    {
        if (state != Evento.Cancelado) throw StateConflict();
    }

    internal static void ValidateMovementState(string tipo, string state)
    {
        if (tipo == "Pago" && state == Evento.Cancelado)
            throw new UnprocessableEntityException("No se pueden registrar pagos para un evento cancelado.", "EVENTO_CANCELADO_NO_ACEPTA_PAGOS");
        if (tipo == "Devolucion" && state is not (Evento.Confirmado or Evento.Cancelado))
            throw new UnprocessableEntityException("Las devoluciones solo se permiten en eventos confirmados o cancelados.", "DEVOLUCION_ESTADO_INVALIDO");
    }

    internal static string AfterPayment(string tipo, string state) =>
        tipo == "Pago" && state == Evento.Pendiente ? Evento.Confirmado : state;

    internal static string AfterBalanceChange(string state, decimal paid, bool requiresAdvance) =>
        state == Evento.Confirmado && paid == 0 && requiresAdvance ? Evento.Pendiente : state;

    private static ConflictException StateConflict() => new("La transición solicitada no es válida para el estado actual.", "TRANSICION_ESTADO_INVALIDA");
}
