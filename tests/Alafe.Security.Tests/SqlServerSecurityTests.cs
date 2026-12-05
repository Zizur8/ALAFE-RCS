using System.Security.Cryptography;
using Alafe.Api.Data;
using Alafe.Api.Data.Seed;
using Alafe.Api.DTOs.Auth;
using Alafe.Api.DTOs.Configuracion;
using Alafe.Api.DTOs.Eventos;
using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.DTOs.Roles;
using Alafe.Api.DTOs.Usuarios;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Alafe.Security.Tests;

public sealed class SqlServerSecurityTests
{
    private static readonly TimeSpan TestTimeout = TimeSpan.FromSeconds(15);

    [SqlServerFact]
    public async Task PasswordResetRevokesSessionsIssuedByAnOverlappingLogin()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, request) = await database.RegisterOwnerAsync();
        var replacementPassword = Guid.NewGuid().ToString("N");
        using var gate = new VerificationGate();

        var login = Task.Run(async () =>
        {
            await using var db = database.Open();
            return await database.Auth(db, gate).LoginAsync(new LoginRequest { Correo = request.Correo, Password = request.Password }, null, null);
        });

        Task reset;
        try
        {
            await gate.Entered.Task.WaitAsync(TestTimeout);
            reset = ResetPasswordAsync();
        }
        finally
        {
            gate.Release.Set();
        }

        await Task.WhenAll(login, reset).WaitAsync(TestTimeout);
        await using var check = database.Open();
        var oldSession = await login;
        var currentVersion = await check.Usuarios.Where(u => u.Id == owner.Id).Select(u => u.TokenVersion).SingleAsync();
        Assert.Equal(owner.TokenVersion + 1, currentVersion);
        Assert.False(await check.RefreshTokens.AnyAsync(t => t.UsuarioId == owner.Id && t.RevocadoEn == null));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => database.Auth(check).RefreshAsync(oldSession.RefreshToken, null, null));

        var newSession = await database.Auth(check).LoginAsync(new LoginRequest { Correo = request.Correo, Password = replacementPassword }, null, null);
        var rotated = await database.Auth(check).RefreshAsync(newSession.RefreshToken, null, null);
        Assert.NotEqual(newSession.RefreshToken, rotated.RefreshToken);

        async Task ResetPasswordAsync()
        {
            await using var db = database.Open();
            var services = database.AsOwner(db, owner);
            await services.Users.ResetPasswordAsync(owner.Id, new CambiarPasswordUsuarioRequest { NuevaPassword = replacementPassword });
        }
    }

    [SqlServerFact]
    public async Task LogoutRevokesTheCurrentRefreshInTheSameSession()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, request) = await database.RegisterOwnerAsync();
        await using var db = database.Open();
        var loginRequest = new LoginRequest { Correo = request.Correo, Password = request.Password };
        var session = await database.Auth(db).LoginAsync(loginRequest, null, null);
        var otherSession = await database.Auth(db).LoginAsync(loginRequest, null, null);
        var successor = await database.Auth(db).RefreshAsync(session.RefreshToken, null, null);
        db.ChangeTracker.Clear();

        await database.Auth(db).LogoutAsync(owner.Id, session.RefreshToken, new LogoutRequest());

        var successorHash = database.HashRefresh(successor.RefreshToken);
        var revoked = await db.RefreshTokens.SingleAsync(t => t.TokenHash == successorHash);
        Assert.NotNull(revoked.RevocadoEn);
        await database.Auth(db).RefreshAsync(otherSession.RefreshToken, null, null);
    }

    [SqlServerFact]
    public async Task ReactivatingARoleDoesNotRestoreItsPreviousRefreshTokens()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, _) = await database.RegisterOwnerAsync();
        int userId;
        AuthSessionResult createdSession;
        await using (var db = database.Open())
        {
            var (roles, users) = database.AsOwner(db, owner);
            var role = await roles.CreateRolAsync(new CrearRolRequest { Nombre = "Operador", PermisoClaves = ["eventos.consultar"] });
            var password = Guid.NewGuid().ToString("N");
            var user = await users.CreateUsuarioAsync(new CrearUsuarioRequest
            {
                NombreCompleto = "Operador de pruebas", Correo = "operador@example.test", Password = password,
                TelefonoPaisCodigo = "MX", Telefono = "5550000012", RolId = role.Id
            });
            userId = user.Id;
            createdSession = await database.Auth(db).LoginAsync(new LoginRequest { Correo = user.Correo, Password = password }, null, null);
            await SetRoleActiveAsync(role.Id, role.Nombre, false);
            await SetRoleActiveAsync(role.Id, role.Nombre, true);
        }

        await using var check = database.Open();
        var refresh = await check.RefreshTokens.AsNoTracking().SingleAsync(t => t.UsuarioId == userId);
        Assert.NotNull(refresh.RevocadoEn);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => database.Auth(check).RefreshAsync(createdSession.RefreshToken, null, null));

        async Task SetRoleActiveAsync(int roleId, string roleName, bool active)
        {
            await using var scope = database.Open();
            await database.AsOwner(scope, owner).Roles.UpdateRolAsync(roleId, new ActualizarRolRequest
            {
                Nombre = roleName, PermisoClaves = ["eventos.consultar"], Activo = active
            });
        }
    }

    [SqlServerFact]
    public async Task DelegatedUserManagementKeepsUneditableAssignments()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, _) = await database.RegisterOwnerAsync();
        await using var db = database.Open();
        var (ownerRoles, ownerUsers) = database.AsOwner(db, owner);
        var first = await db.Agendas.Select(a => a.Id).SingleAsync();
        var second = await new AgendaAdministrationService(db, OwnerContext(owner)).CreateAgendaAsync(new GuardarAgendaRequest
        {
            Nombre = "Agenda secundaria", ZonaHoraria = "America/Matamoros", NombreEventoDefault = "Evento", Activo = true
        });
        var role = await ownerRoles.CreateRolAsync(new CrearRolRequest { Nombre = "Gestión delegada", PermisoClaves = ["usuarios.administrar"] });
        var manager = await ownerUsers.CreateUsuarioAsync(StaffRequest("gestor", role.Id, first));
        var employee = await ownerUsers.CreateUsuarioAsync(StaffRequest("empleado", role.Id, first, second.Id));

        await using var delegatedDb = database.Open();
        var actor = new CurrentUser(manager.Id, owner.PropietarioId, role.Id, false, 1);
        var users = new UsuarioService(delegatedDb, actor, new PasswordHasher<Usuario>(), new AgendaAccessService(delegatedDb, actor), new PermissionAccess(delegatedDb, actor));

        await Assert.ThrowsAsync<ForbiddenException>(() => users.CreateUsuarioAsync(StaffRequest("alta", role.Id, second.Id)));
        await Assert.ThrowsAsync<ForbiddenException>(() => users.UpdateUsuarioAsync(manager.Id, EditUser(manager, first, second.Id)));
        var updated = await users.UpdateUsuarioAsync(employee.Id, EditUser(employee));
        Assert.Equal([second.Id], updated.Agendas.Select(a => a.Id));
    }

    [SqlServerFact]
    public async Task EventCreationAndPaymentRegistrationUseIndependentPermissions()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, _) = await database.RegisterOwnerAsync();
        await using var db = database.Open();
        var (roles, users) = database.AsOwner(db, owner);
        var agendaId = await db.Agendas.Select(a => a.Id).SingleAsync();
        var scheduler = await roles.CreateRolAsync(new CrearRolRequest { Nombre = "Agenda", PermisoClaves = ["eventos.crear"] });
        var cashier = await roles.CreateRolAsync(new CrearRolRequest { Nombre = "Caja", PermisoClaves = [MovementPermissions.Record] });
        var schedulerUser = await users.CreateUsuarioAsync(StaffRequest("agenda", scheduler.Id, agendaId));
        var cashierUser = await users.CreateUsuarioAsync(StaffRequest("caja", cashier.Id, agendaId));

        await using var eventDb = database.Open();
        var eventActor = new CurrentUser(schedulerUser.Id, owner.PropietarioId, scheduler.Id, false, 1);
        var events = new EventoService(eventDb, eventActor, new AgendaAccessService(eventDb, eventActor), new EventoTimeZoneHelper(), new PermissionAccess(eventDb, eventActor));
        await Assert.ThrowsAsync<ForbiddenException>(() => events.CreateAsync(new CreateEventoRequest { AgendaId = agendaId, AnticipoMonto = 50 }));
        var created = await events.CreateAsync(new CreateEventoRequest
        {
            AgendaId = agendaId, Titulo = "Reserva de prueba", CostoBase = 100,
            InicioLocal = new DateTime(2035, 6, 1, 12, 0, 0), FinLocal = new DateTime(2035, 6, 1, 14, 0, 0)
        });
        Assert.Equal(0, created.MontoPagado);

        await using var paymentDb = database.Open();
        var paymentActor = new CurrentUser(cashierUser.Id, owner.PropietarioId, cashier.Id, false, 1);
        var payments = new MovimientoService(paymentDb, paymentActor, new AgendaAccessService(paymentDb, paymentActor), new EventoTimeZoneHelper(), new PermissionAccess(paymentDb, paymentActor));
        var payment = new CreateMovimientoRequest("Pago", "Abono", "Efectivo", "MXN", 50, 1, null, null, null, null, created.RowVersion);
        await payments.CreateAsync(created.Id, payment);
        await Assert.ThrowsAsync<ForbiddenException>(() => payments.CreateAsync(created.Id, payment with { Tipo = "Devolucion", Concepto = "Devolucion" }));
        Assert.Equal(50, await paymentDb.Eventos.Where(e => e.Id == created.Id).Select(e => e.MontoPagado).SingleAsync());
    }

    [SqlServerFact]
    public async Task MigrationRevokesLegacyRowsAndIsIdempotent()
    {
        await using var database = await TestDatabase.CreateAsync();
        var (owner, _) = await database.RegisterOwnerAsync();
        await using var db = database.Open();
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE dbo.RefreshTokens DROP CONSTRAINT CK_RefreshTokens_TokenVersion;
            ALTER TABLE dbo.RefreshTokens DROP COLUMN TokenVersion;
            DELETE rp FROM dbo.RolPermisos AS rp INNER JOIN dbo.Permisos AS p ON p.Id = rp.PermisoId WHERE p.Modulo = N'Movimientos';
            DELETE FROM dbo.Permisos WHERE Modulo = N'Movimientos';
            """);
        var path = Path.Combine(AppContext.BaseDirectory, "008_Version_Refresh_Y_Permisos_Movimientos.sql");
        var migration = await File.ReadAllTextAsync(path);

        await db.Database.ExecuteSqlRawAsync(migration);
        var legacy = await db.RefreshTokens.AsNoTracking().SingleAsync(t => t.UsuarioId == owner.Id);
        Assert.Equal(0, legacy.TokenVersion);
        Assert.NotNull(legacy.RevocadoEn);
        await db.Database.ExecuteSqlRawAsync(migration);
        var repeated = await db.RefreshTokens.AsNoTracking().SingleAsync(t => t.Id == legacy.Id);
        Assert.Equal(legacy.RevocadoEn, repeated.RevocadoEn);

        var roles = await db.Roles.AsNoTracking().Where(r => r.PropietarioId == owner.PropietarioId).Select(r => new
        {
            r.Nombre,
            Permissions = r.RolPermisos.Where(rp => rp.Permiso!.Modulo == "Movimientos").Select(rp => rp.Permiso!.Clave).OrderBy(key => key).ToList()
        }).ToDictionaryAsync(r => r.Nombre, r => r.Permissions);
        Assert.Equal([MovementPermissions.Void, MovementPermissions.Read, MovementPermissions.Refund, MovementPermissions.Record], roles["Administrador"]);
        Assert.Equal([MovementPermissions.Read, MovementPermissions.Record], roles["Recepcionista"]);
    }

    private static CurrentUser OwnerContext(Usuario owner) => new(owner.Id, owner.PropietarioId, owner.RolId, true, owner.TokenVersion);

    private static CrearUsuarioRequest StaffRequest(string name, int role, params int[] agendaIds) => new()
    {
        NombreCompleto = name, Correo = $"{name}@example.test", Password = Guid.NewGuid().ToString("N"),
        TelefonoPaisCodigo = "MX", Telefono = "5550000013", RolId = role, AgendaIds = agendaIds
    };

    private static ActualizarUsuarioRequest EditUser(UsuarioDto user, params int[] agendaIds) => new()
    {
        NombreCompleto = user.NombreCompleto, TelefonoPaisCodigo = user.TelefonoPaisCodigo, Telefono = user.Telefono,
        RolId = user.RolId, Activo = user.Activo, AgendaIds = agendaIds
    };

    private sealed class VerificationGate : IPasswordHasher<Usuario>, IDisposable
    {
        private readonly PasswordHasher<Usuario> hasher = new();
        public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public ManualResetEventSlim Release { get; } = new();

        public string HashPassword(Usuario user, string password) => hasher.HashPassword(user, password);

        public PasswordVerificationResult VerifyHashedPassword(Usuario user, string hashedPassword, string providedPassword)
        {
            Entered.SetResult();
            if (!Release.Wait(TestTimeout)) throw new TimeoutException();
            return hasher.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }

        public void Dispose() => Release.Dispose();
    }

    private sealed class TestDatabase(DbContextOptions<AlafeDbContext> dbOptions) : IAsyncDisposable
    {
        private readonly PasswordHasher<Usuario> hasher = new();
        private readonly IOptions<JwtOptions> jwtOptions = Options.Create(new JwtOptions
        {
            Key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)), Issuer = "example.test", Audience = "example.test"
        });

        public static async Task<TestDatabase> CreateAsync()
        {
            var connection = new SqlConnectionStringBuilder(Environment.GetEnvironmentVariable("ALAFE_TEST_SQLSERVER"))
            {
                InitialCatalog = $"AlafeTests_{Guid.NewGuid():N}"
            };
            var database = new TestDatabase(new DbContextOptionsBuilder<AlafeDbContext>().UseSqlServer(connection.ConnectionString).Options);
            await using var db = database.Open();
            await db.Database.EnsureCreatedAsync();
            await new DatabaseSeeder(db, database.hasher, NullLogger<DatabaseSeeder>.Instance).SeedAsync(development: false);
            return database;
        }

        public AlafeDbContext Open() => new(dbOptions);

        public string HashRefresh(string token) => new JwtTokenService(jwtOptions).ComputeHash(token);

        public AuthService Auth(AlafeDbContext db, IPasswordHasher<Usuario>? hash = null) =>
            new(db, hash ?? hasher, new JwtTokenService(jwtOptions), jwtOptions, new AgendaAccessService(db, new CurrentUser(null, null, null, false, null)));

        public (RolService Roles, UsuarioService Users) AsOwner(AlafeDbContext db, Usuario owner)
        {
            var actor = OwnerContext(owner);
            return (new RolService(db, actor), new UsuarioService(db, actor, hasher, new AgendaAccessService(db, actor), new PermissionAccess(db, actor)));
        }

        public async Task<(Usuario Owner, RegisterOwnerRequest Request)> RegisterOwnerAsync()
        {
            await using var db = Open();
            var request = new RegisterOwnerRequest
            {
                Correo = "owner@example.test", Password = Guid.NewGuid().ToString("N"), NombreCompleto = "Titular de pruebas",
                NombreEspacioTrabajo = "Tenant de pruebas", PaisCodigo = "MX", TelefonoPaisCodigo = "MX", Telefono = "5550000011",
                PlanId = await db.Planes.Where(p => p.Codigo == "EMPRESARIAL").Select(p => p.Id).SingleAsync(), NombreAgenda = "Agenda de pruebas"
            };
            await Auth(db).RegisterOwnerAsync(request, null, null);
            return (await db.Usuarios.AsNoTracking().SingleAsync(), request);
        }

        public async ValueTask DisposeAsync()
        {
            await using var db = Open();
            await db.Database.EnsureDeletedAsync();
        }
    }
}

internal sealed class SqlServerFactAttribute : FactAttribute
{
    public SqlServerFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ALAFE_TEST_SQLSERVER")))
            Skip = "Se necesita una instancia SQL Server de pruebas para crear bases aisladas.";
    }
}
