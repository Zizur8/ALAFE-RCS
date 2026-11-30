using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Data.Extensions;

public static class SqlAppLockExtensions
{
    public static async Task<int> AcquireExclusiveAppLockAsync(
        this DatabaseFacade database,
        IDbContextTransaction tx,
        string resource,
        int timeoutMs,
        CancellationToken ct = default)
    {
        _ = database;
        var connection = tx.GetDbTransaction().Connection!;
        await using var command = connection.CreateCommand();
        command.Transaction = tx.GetDbTransaction();
        command.CommandText = $"DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource=@resource, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout={timeoutMs}; SELECT @r;";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@resource";
        parameter.Value = resource;
        command.Parameters.Add(parameter);
        return Convert.ToInt32(await command.ExecuteScalarAsync(ct));
    }
}
