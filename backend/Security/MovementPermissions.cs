namespace Alafe.Api.Security;

public static class MovementPermissions
{
    public const string Read = "movimientos.consultar";
    public const string Record = "movimientos.registrar";
    public const string Refund = "movimientos.devoluciones";
    public const string Void = "movimientos.anular";

    internal static string ForType(string tipo) => tipo == "Devolucion" ? Refund : Record;
}
