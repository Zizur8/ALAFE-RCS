using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Alafe.Api.Services;
using Alafe.Api.Data.Extensions;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Middlewares;

/// <summary>
/// Converts application exceptions to RFC 7807 Problem Details responses.
/// </summary>
public sealed class ExceptionMiddleware(RequestDelegate next, ILogger<ExceptionMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (Exception exception)
        {
            var responseException = exception is DbUpdateException dbException
                ? SqlConstraintErrors.Translate(dbException) ?? (Exception)exception
                : exception;
            var (status, code) = MapException(responseException);
            if (status >= StatusCodes.Status500InternalServerError)
            {
                logger.LogError(exception, "Unhandled exception processing {Method} {Path}",
                    context.Request.Method, context.Request.Path);
            }
            else
            {
                logger.LogWarning(exception, "Request rejected with {StatusCode} for {Method} {Path}",
                    status, context.Request.Method, context.Request.Path);
            }

            if (context.Response.HasStarted) throw;

            var problem = new ProblemDetails
            {
                Status = status,
                Title = TitleFor(status),
                Detail = status >= StatusCodes.Status500InternalServerError
                    ? "Ocurrió un error inesperado. Intente de nuevo."
                    : responseException.Message,
                Instance = context.Request.Path
            };
            problem.Extensions["traceId"] = context.TraceIdentifier;
            if (responseException is ApiApplicationException applicationException)
            {
                problem.Extensions["code"] = applicationException.Code;
                if (applicationException.Meta is not null)
                    problem.Extensions["meta"] = applicationException.Meta;
            }
            else if (code is not null)
            {
                problem.Extensions["code"] = code;
            }

            context.Response.Clear();
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/problem+json";
            await JsonSerializer.SerializeAsync(context.Response.Body, problem,
                new JsonSerializerOptions(JsonSerializerDefaults.Web), context.RequestAborted);
        }
    }

    private static (int Status, string? Code) MapException(Exception exception) => exception switch
    {
        KeyNotFoundException => (StatusCodes.Status404NotFound, "NOT_FOUND"),
        UnauthorizedAccessException => (StatusCodes.Status401Unauthorized, "UNAUTHORIZED"),
        ForbiddenException => (StatusCodes.Status403Forbidden, "FORBIDDEN"),
        ConflictException => (StatusCodes.Status409Conflict, "CONFLICT"),
        UnprocessableEntityException => (StatusCodes.Status422UnprocessableEntity, "UNPROCESSABLE_ENTITY"),
        ServiceUnavailableException => (StatusCodes.Status503ServiceUnavailable, "SERVICE_UNAVAILABLE"),
        ValidationException => (StatusCodes.Status422UnprocessableEntity, "UNPROCESSABLE_ENTITY"),
        ArgumentException => (StatusCodes.Status400BadRequest, "BAD_REQUEST"),
        BadHttpRequestException => (StatusCodes.Status400BadRequest, "BAD_REQUEST"),
        _ => (StatusCodes.Status500InternalServerError, null)
    };

    private static string TitleFor(int status) => status switch
    {
        StatusCodes.Status400BadRequest => "Bad Request",
        StatusCodes.Status401Unauthorized => "Unauthorized",
        StatusCodes.Status403Forbidden => "Forbidden",
        StatusCodes.Status404NotFound => "Not Found",
        StatusCodes.Status409Conflict => "Conflict",
        StatusCodes.Status422UnprocessableEntity => "Unprocessable Entity",
        StatusCodes.Status503ServiceUnavailable => "Service Unavailable",
        _ => "Internal Server Error"
    };
}
