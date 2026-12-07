using CMS.API.Controllers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Reflection;
using Xunit;

namespace CMS.IntegrationTests;

public class NotificationIntegrationTests
{
    [Fact]
    public void SaveRules_HasAuthorizeAttributeWithSuperAdminAndAdmin()
    {
        var method = typeof(NotificationsController).GetMethod("SaveRules");
        Assert.NotNull(method);

        var authAttr = method.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(authAttr);
        Assert.Equal("SuperAdmin,Admin", authAttr.Roles);
    }

    [Fact]
    public void NotificationsController_HasExpectedActionAttributes()
    {
        var getMethod = typeof(NotificationsController).GetMethod("GetNotifications");
        Assert.NotNull(getMethod);
        Assert.NotNull(getMethod.GetCustomAttribute<HttpGetAttribute>());

        var markAllMethod = typeof(NotificationsController).GetMethod("MarkAllAsRead");
        Assert.NotNull(markAllMethod);
        var postAttr = markAllMethod.GetCustomAttribute<HttpPostAttribute>();
        Assert.NotNull(postAttr);
        Assert.Equal("mark-all-read", postAttr.Template);

        var broadcastMethod = typeof(NotificationsController).GetMethod("Broadcast");
        Assert.NotNull(broadcastMethod);
        var broadcastAttr = broadcastMethod.GetCustomAttribute<HttpPostAttribute>();
        Assert.NotNull(broadcastAttr);
        Assert.Equal("broadcast", broadcastAttr.Template);
    }
}
