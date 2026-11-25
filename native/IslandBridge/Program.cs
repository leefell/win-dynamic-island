using System.IO;
using System.Text.Json;
using System.Windows;
using Windows.Media.Control;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

internal class Program
{
    [STAThread]
    static void Main()
    {
        var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        app.Startup += async (_, _) =>
        {
            using var input = new StreamReader(Console.OpenStandardInput());
            Task? permissionRequest = null;
            while (await input.ReadLineAsync() is string line)
            {
                Request? command;
                try
                {
                    command = JsonSerializer.Deserialize<Request>(line);
                }
                catch (JsonException)
                {
                    continue;
                }
                if (command == null)
                    continue;
                if (command.action == "notifications-request")
                {
                    if (permissionRequest is { IsCompleted: false })
                        Reply(command.id, Unavailable());
                    else
                        permissionRequest = Respond(command);
                }
                else
                {
                    await Respond(command);
                }
            }
            app.Shutdown();
        };
        app.Run();
    }

    record Request(int id, string action);

    static object Unavailable() => new { status = "unavailable", items = Array.Empty<object>() };

    static void Reply(int id, object result) => Console.WriteLine(JsonSerializer.Serialize(new { id, result }));

    static async Task Respond(Request command)
    {
        object result;
        try
        {
            result = await Execute(command.action);
        }
        catch
        {
            result = Unavailable();
        }
        Reply(command.id, result);
    }

    static async Task<object> Execute(string action)
    {
        if (action.StartsWith("notifications"))
        {
            try
            {
                _ = Windows.ApplicationModel.Package.Current.Id;
            }
            catch
            {
                return new { status = "needs-package", items = Array.Empty<object>() };
            }
            var listener = UserNotificationListener.Current;
            var access = listener.GetAccessStatus();
            if (action == "notifications-request")
            {
                var host = new Window
                {
                    Title = "Island · Acesso às notificações",
                    Width = 420,
                    Height = 140,
                    WindowStartupLocation = WindowStartupLocation.CenterScreen,
                    Content = "Autorize o acesso no diálogo do Windows para ver suas notificações na Island."
                };
                host.Show();
                try
                {
                    access = await listener.RequestAccessAsync();
                }
                finally
                {
                    host.Close();
                }
            }
            if (access != UserNotificationListenerAccessStatus.Allowed)
                return new { status = access == UserNotificationListenerAccessStatus.Denied ? "denied" : "permission", items = Array.Empty<object>() };
            var items = new List<object>();
            foreach (var n in (await listener.GetNotificationsAsync(NotificationKinds.Toast)).OrderByDescending(n => n.CreationTime).Take(100))
            {
                try
                {
                    var texts = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric)?.GetTextElements().Select(t => t.Text).ToArray() ?? [];
                    items.Add(new
                    {
                        id = n.Id.ToString(),
                        app = n.AppInfo.DisplayInfo.DisplayName,
                        title = texts.FirstOrDefault() ?? "Notificação",
                        body = string.Join("\n", texts.Skip(1)),
                        time = n.CreationTime.ToUnixTimeMilliseconds()
                    });
                }
                catch
                {
                    /* One malformed toast must not hide the others. */
                }
            }
            return new { status = "ready", items };
        }
        if (action.StartsWith("spotify"))
        {
            var manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var session = manager.GetSessions().FirstOrDefault(s => s.SourceAppUserModelId.Contains("spotify", StringComparison.OrdinalIgnoreCase));
            if (session == null)
                return new { status = "inactive" };
            bool ok = true;
            if (action == "spotify-toggle")
                ok = await session.TryTogglePlayPauseAsync();
            else if (action == "spotify-next")
                ok = await session.TrySkipNextAsync();
            else if (action == "spotify-previous")
                ok = await session.TrySkipPreviousAsync();
            var props = await session.TryGetMediaPropertiesAsync();
            var info = session.GetPlaybackInfo();
            return new
            {
                status = ok ? "ready" : "unsupported",
                title = props.Title,
                artist = props.Artist,
                playing = info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing,
                canToggle = info.Controls.IsPlayPauseToggleEnabled,
                canNext = info.Controls.IsNextEnabled,
                canPrevious = info.Controls.IsPreviousEnabled
            };
        }
        throw new InvalidOperationException();
    }
}
