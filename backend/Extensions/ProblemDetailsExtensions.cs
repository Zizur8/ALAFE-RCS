using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Extensions;

public static class ProblemDetailsExtensions
{
    public static WebApplication UseAlafeStatusCodeProblemDetails(this WebApplication app)
    {
        app.UseStatusCodePages(async statusCodeContext =>
        {
            var context = statusCodeContext.HttpContext;
            var status = context.Response.StatusCode;
            var problem = new ProblemDetails
            {
                Status = status,
                Title = status switch
                {
                    StatusCodes.Status401Unauthorized => "Unauthorized",
                    StatusCodes.Status403Forbidden => "Forbidden",
                    StatusCodes.Status404NotFound => "Not Found",
                    _ => "Request Error"
                },
                Detail = "La solicitud no se pudo completar.",
                Instance = context.Request.Path
            };
            problem.Extensions["traceId"] = context.TraceIdentifier;
            context.Response.ContentType = "application/problem+json";
            await JsonSerializer.SerializeAsync(context.Response.Body, problem,
                new JsonSerializerOptions(JsonSerializerDefaults.Web), context.RequestAborted);
        });

        return app;
    }
}
