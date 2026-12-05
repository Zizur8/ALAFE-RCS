using Alafe.Api.Controllers;
using Alafe.Api.DTOs.Eventos;
using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Alafe.Api.Services.Rules;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Alafe.Security.Tests;

public sealed class AuthorizationTests
{
    [Fact]
    public void DelegationPreservesAssignmentsOutsideTheEditableSet()
    {
        var desired = AgendaDelegation.Resolve([2], [1, 3], [1, 2], preserveOutsideScope: true);
        Assert.Equal([2, 3], desired.Order());
    }

    [Fact]
    public void DelegationValidatesNewAssignments()
    {
        Assert.Throws<ForbiddenException>(() => AgendaDelegation.Resolve([2], [], [1], preserveOutsideScope: true));
        Assert.Throws<ForbiddenException>(() => AgendaDelegation.Resolve([3], [2], [1], preserveOutsideScope: true));
    }

    [Fact]
    public void GlobalManagementCanReplaceAssignments()
    {
        var desired = AgendaDelegation.Resolve([3, 3], [1, 2], [1, 2, 3], preserveOutsideScope: false);
        Assert.Equal([3], desired);
    }

    [Theory]
    [InlineData(nameof(MovimientosController.GetByEvento), MovementPermissions.Read)]
    [InlineData(nameof(MovimientosController.Create), "movimientos.registrar|movimientos.devoluciones")]
    [InlineData(nameof(MovimientosController.Anular), MovementPermissions.Void)]
    public async Task MovementEndpointsDeclareTheirFinancialPolicies(string action, string permissions)
    {
        var attribute = Assert.Single(typeof(MovimientosController).GetMethod(action)!
            .GetCustomAttributes(inherit: true).OfType<AuthorizeAttribute>());
        var provider = new PermissionPolicyProvider(Options.Create(new AuthorizationOptions()));
        var policy = await provider.GetPolicyAsync(attribute.Policy!);
        var requirement = Assert.Single(policy!.Requirements.OfType<PermissionRequirement>());
        Assert.Equal(permissions.Split('|'), requirement.Permissions);
    }

    [Theory]
    [InlineData("Pago", "Abono", MovementPermissions.Record)]
    [InlineData("Devolucion", "Devolucion", MovementPermissions.Refund)]
    public async Task MovementServiceRequiresPermissionForTheSelectedOperation(string type, string concept, string requiredPermission)
    {
        var actor = new CurrentUser(UsuarioId: 1, PropietarioId: 1, RolId: null, EsPropietario: false, TokenVersion: 1);
        var service = new MovimientoService(null!, actor, null!, new EventoTimeZoneHelper(), new PermissionAccess(null!, actor));
        var request = new CreateMovimientoRequest(type, concept, "Efectivo", "MXN", 100, 1, null, null, null, null, "");

        Assert.Equal(requiredPermission, MovementPermissions.ForType(type));
        await Assert.ThrowsAsync<ForbiddenException>(() => service.CreateAsync(1, request));
    }

    [Fact]
    public async Task InitialAdvanceRequiresFinancialPermissionBeforeWriting()
    {
        var actor = new CurrentUser(1, 1, null, false, 1);
        var service = new EventoService(null!, actor, null!, new EventoTimeZoneHelper(), new PermissionAccess(null!, actor));

        await Assert.ThrowsAsync<ForbiddenException>(() => service.CreateAsync(new CreateEventoRequest { AnticipoMonto = 100 }));
    }

    [Fact]
    public async Task MutationWithoutReadPermissionDoesNotReturnTheLedger()
    {
        var actor = new CurrentUser(1, 1, null, false, 1);
        var service = new MovementWriter();
        var controller = new MovimientosController(service, new PermissionAccess(null!, actor));

        var result = await controller.Anular(1, 2, new AnularMovimientoRequest("Corrección", ""), CancellationToken.None);

        Assert.True(service.Saved);
        Assert.IsType<NoContentResult>(result.Result);
    }

    private sealed class MovementWriter : IMovimientoService
    {
        public bool Saved { get; private set; }

        public Task<EventoMovimientosResponseDto> GetByEventoAsync(int eventoId, CancellationToken ct) =>
            throw new InvalidOperationException("La escritura no requiere leer el historial.");

        public Task CreateAsync(int eventoId, CreateMovimientoRequest request, CancellationToken ct) => Task.CompletedTask;

        public Task AnularAsync(int eventoId, int movimientoId, AnularMovimientoRequest request, CancellationToken ct)
        {
            Saved = true;
            return Task.CompletedTask;
        }
    }
}

internal sealed record CurrentUser(int? UsuarioId, int? PropietarioId, int? RolId, bool EsPropietario, int? TokenVersion) : ICurrentUserService
{
    public bool IsAuthenticated => UsuarioId is not null;
}
