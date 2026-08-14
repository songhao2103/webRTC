# Hợp đồng SignalR Hub cho WebRTC 1-1

Tài liệu này mô tả **đúng payload và số lượng tham số** mà frontend hiện tại gửi đến/nhận từ SignalR Hub. Backend ASP.NET Core phải khớp các chữ ký này để điều phối SDP và ICE candidate giữa hai peer.

> SignalR chỉ chuyển dữ liệu signaling. Audio/video không đi qua Hub.

## 1. Endpoint và định danh người dùng

Frontend kết nối theo URL:

```text
{VITE_SIGNALR_HUB_URL}?userId={userId}
```

Ví dụ:

```text
https://localhost:7000/callhub?userId=1001
```

Trong frontend, các request định tuyến (`TargetUserId`) đang được ép về `number`. Vì vậy Hub nên dùng `int` hoặc `long` cho User ID, và UI nên nhập ID số, ví dụ `1001`, `1002`.

Hub cần lưu ánh xạ `userId -> connectionId`. Khi một user kết nối lại, thay connection ID cũ bằng connection ID mới.

## 2. Quy ước JSON

Frontend gửi property PascalCase ở một số request (`TargetUserId`, `Sdp`, `Candidate`) và nhận property camelCase (`fromUserId`, `sdp`, `sdpMid`).

ASP.NET Core SignalR dùng `System.Text.Json` mặc định sẽ:

- Bind request không phân biệt hoa/thường.
- Serialize DTO từ C# sang JSON camelCase.

Do đó, dùng property C# PascalCase là phù hợp. Không cần tự đổi JSON naming policy nếu dùng các DTO bên dưới.

## 3. DTO C#

```csharp
namespace DemoWebRtc.Hubs.Contracts;

public sealed class TargetUserRequest
{
    public int TargetUserId { get; init; }
}

public sealed class SendOfferRequest
{
    public int TargetUserId { get; init; }
    public string Sdp { get; init; } = string.Empty;
}

public sealed class IceCandidateRequest
{
    public int TargetUserId { get; init; }
    public string Candidate { get; init; } = string.Empty;
    public string? SdpMid { get; init; }
    public int? SdpMLineIndex { get; init; }
}

// Payload SDP được dùng cho SendAnswer và ReceiveAnswer.
public sealed class SdpPayload
{
    public string Sdp { get; init; } = string.Empty;
    // Giá trị hợp lệ: "offer" hoặc "answer".
    public string Type { get; init; } = string.Empty;
}

// Payload một tham số của event ReceiveOffer.
public sealed class ReceiveOfferNotification
{
    public int FromUserId { get; init; }
    public string Sdp { get; init; } = string.Empty;
}

// Payload ICE peer nhận được, không có TargetUserId.
public sealed class IceCandidatePayload
{
    public string Candidate { get; init; } = string.Empty;
    public string? SdpMid { get; init; }
    public int? SdpMLineIndex { get; init; }
}

// Payload IncomingCall và CallAccepted.
public sealed class CallActionResponse
{
    public int FromUserId { get; init; }
}
```

`SdpMid` và `SdpMLineIndex` là bắt buộc về mặt forwarding: candidate string không tự chứa vị trí media section. Hub phải giữ và gửi lại cả hai field.

## 4. Client gọi Hub: method và request

Các method sau là contract **hiện tại** của frontend. Số đối số của `Invoke` phải khớp chính xác với chữ ký Hub.

| Hub method | Chữ ký C# phải có | Payload từ frontend |
| --- | --- | --- |
| `CallUser` | `Task CallUser(TargetUserRequest request)` | `{ "targetUserId": 1002 }` |
| `AcceptCall` | `Task AcceptCall(TargetUserRequest request)` | `{ "targetUserId": 1001 }` |
| `RejectCall` | `Task RejectCall(string callerId)` | `"1001"` |
| `SendOffer` | `Task SendOffer(SendOfferRequest request)` | `{ "targetUserId": 1002, "sdp": "v=0..." }` |
| `SendAnswer` | `Task SendAnswer(string targetUserId, SdpPayload answer)` | `"1001", { "sdp": "v=0...", "type": "answer" }` |
| `SendIceCandidate` | `Task SendIceCandidate(IceCandidateRequest request)` | `{ "targetUserId": 1002, "candidate": "candidate:...", "sdpMid": "0", "sdpMLineIndex": 0 }` |
| `EndCall` | `Task EndCall(string targetUserId)` | `"1002"` |

### Ví dụ các request thực tế

```json
// CallUser / AcceptCall
{ "targetUserId": 1002 }
```

```json
// SendOffer
{
  "targetUserId": 1002,
  "sdp": "v=0\r\no=- 123..."
}
```

```json
// Tham số thứ hai của SendAnswer
{
  "sdp": "v=0\r\no=- 456...",
  "type": "answer"
}
```

```json
// SendIceCandidate
{
  "targetUserId": 1002,
  "candidate": "candidate:1 1 udp 2122260223 192.168.1.10 50000 typ host",
  "sdpMid": "0",
  "sdpMLineIndex": 0
}
```

## 5. Hub gửi về client: event và response

Tên event phân biệt đúng chính tả. Các event có nhiều tham số phải gọi `SendAsync` với nhiều argument, không bọc chúng vào một object trừ khi bảng ghi rõ một object.

| Event | Lệnh backend | Callback frontend đang nhận |
| --- | --- | --- |
| `IncomingCall` | `SendAsync("IncomingCall", CallActionResponse)` | `(caller) => caller.fromUserId` |
| `CallAccepted` | `SendAsync("CallAccepted", CallActionResponse)` | `(remote) => remote.fromUserId` |
| `CallRejected` | `SendAsync("CallRejected", fromUserId)` | `(fromUserId) => ...` |
| `ReceiveOffer` | `SendAsync("ReceiveOffer", ReceiveOfferNotification)` | `(payload) => payload.fromUserId, payload.sdp` |
| `ReceiveAnswer` | `SendAsync("ReceiveAnswer", fromUserId, SdpPayload)` | `(fromUserId, answer) => answer.sdp, answer.type` |
| `ReceiveIceCandidate` | `SendAsync("ReceiveIceCandidate", fromUserId, IceCandidatePayload)` | `(fromUserId, candidate) => candidate.candidate/sdpMid/sdpMLineIndex` |
| `CallEnded` | `SendAsync("CallEnded", fromUserId)` | `(fromUserId) => ...` |

Ví dụ JSON frontend nhận được sau khi ASP.NET Core serialize:

```json
// IncomingCall hoặc CallAccepted
{ "fromUserId": 1001 }
```

```json
// ReceiveOffer: một object, không phải (fromUserId, offer)
{ "fromUserId": 1001, "sdp": "v=0\r\no=- 123..." }
```

```json
// Tham số thứ hai của ReceiveAnswer
{ "sdp": "v=0\r\no=- 456...", "type": "answer" }
```

```json
// Tham số thứ hai của ReceiveIceCandidate
{
  "candidate": "candidate:1 1 udp 2122260223 192.168.1.10 50000 typ host",
  "sdpMid": "0",
  "sdpMLineIndex": 0
}
```

## 6. Hub mẫu hoàn chỉnh

```csharp
using System.Collections.Concurrent;
using DemoWebRtc.Hubs.Contracts;
using Microsoft.AspNetCore.SignalR;

namespace DemoWebRtc.Hubs;

public sealed class CallHub : Hub
{
    private static readonly ConcurrentDictionary<int, string> Connections = new();

    public override async Task OnConnectedAsync()
    {
        var rawUserId = Context.GetHttpContext()?.Request.Query["userId"].ToString();
        if (!int.TryParse(rawUserId, out var userId))
        {
            Context.Abort();
            return;
        }

        Connections[userId] = Context.ConnectionId;
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var disconnected = Connections.FirstOrDefault(pair => pair.Value == Context.ConnectionId);
        if (!disconnected.Equals(default(KeyValuePair<int, string>)))
        {
            Connections.TryRemove(disconnected.Key, out _);
        }

        await base.OnDisconnectedAsync(exception);
    }

    public async Task CallUser(TargetUserRequest request)
    {
        var callerId = GetCurrentUserId();
        var targetConnectionId = GetConnectionId(request.TargetUserId);

        await Clients.Client(targetConnectionId).SendAsync(
            "IncomingCall",
            new CallActionResponse { FromUserId = callerId });
    }

    public async Task AcceptCall(TargetUserRequest request)
    {
        var calleeId = GetCurrentUserId();
        var callerConnectionId = GetConnectionId(request.TargetUserId);

        await Clients.Client(callerConnectionId).SendAsync(
            "CallAccepted",
            new CallActionResponse { FromUserId = calleeId });
    }

    public async Task RejectCall(string callerId)
    {
        var calleeId = GetCurrentUserId();
        var callerConnectionId = GetConnectionId(ParseUserId(callerId));

        await Clients.Client(callerConnectionId).SendAsync("CallRejected", calleeId);
    }

    public async Task SendOffer(SendOfferRequest request)
    {
        var callerId = GetCurrentUserId();
        var calleeConnectionId = GetConnectionId(request.TargetUserId);

        await Clients.Client(calleeConnectionId).SendAsync(
            "ReceiveOffer",
            new ReceiveOfferNotification
            {
                FromUserId = callerId,
                Sdp = request.Sdp,
            });
    }

    public async Task SendAnswer(string targetUserId, SdpPayload answer)
    {
        var calleeId = GetCurrentUserId();
        var callerConnectionId = GetConnectionId(ParseUserId(targetUserId));

        if (!string.Equals(answer.Type, "answer", StringComparison.Ordinal))
            throw new HubException("SendAnswer chỉ nhận SDP type = answer.");

        await Clients.Client(callerConnectionId).SendAsync(
            "ReceiveAnswer",
            calleeId,
            answer);
    }

    public async Task SendIceCandidate(IceCandidateRequest request)
    {
        var fromUserId = GetCurrentUserId();
        var targetConnectionId = GetConnectionId(request.TargetUserId);

        await Clients.Client(targetConnectionId).SendAsync(
            "ReceiveIceCandidate",
            fromUserId,
            new IceCandidatePayload
            {
                Candidate = request.Candidate,
                SdpMid = request.SdpMid,
                SdpMLineIndex = request.SdpMLineIndex,
            });
    }

    public async Task EndCall(string targetUserId)
    {
        var fromUserId = GetCurrentUserId();
        var targetConnectionId = GetConnectionId(ParseUserId(targetUserId));

        await Clients.Client(targetConnectionId).SendAsync("CallEnded", fromUserId);
    }

    private int GetCurrentUserId()
    {
        var rawUserId = Context.GetHttpContext()?.Request.Query["userId"].ToString();
        return ParseUserId(rawUserId);
    }

    private static int ParseUserId(string? value)
    {
        if (!int.TryParse(value, out var userId))
            throw new HubException("userId phải là số nguyên hợp lệ.");
        return userId;
    }

    private static string GetConnectionId(int userId)
    {
        if (!Connections.TryGetValue(userId, out var connectionId))
            throw new HubException($"Người dùng {userId} hiện không online.");
        return connectionId;
    }
}
```

## 7. Đăng ký SignalR và CORS

Trong `Program.cs`:

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR();
builder.Services.AddCors(options =>
{
    options.AddPolicy("frontend", policy => policy
        .WithOrigins("http://localhost:5173", "https://localhost:5173")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());
});

var app = builder.Build();

app.UseHttpsRedirection();
app.UseCors("frontend");
app.MapHub<CallHub>("/callhub");

app.Run();
```

`AllowAnyOrigin()` không thể dùng cùng `AllowCredentials()`. Thay bằng đúng origin frontend thực tế.

## 8. Luồng signaling bắt buộc

1. A gọi `CallUser({ targetUserId: B })`.
2. Hub gửi `IncomingCall({ fromUserId: A })` cho B.
3. B gọi `AcceptCall({ targetUserId: A })`.
4. Hub gửi `CallAccepted({ fromUserId: B })` cho A.
5. A tạo offer và gọi `SendOffer({ targetUserId: B, sdp })`.
6. Hub gửi **một object** `ReceiveOffer({ fromUserId: A, sdp })` cho B.
7. B set remote description với `type: "offer"`, tạo answer, gọi `SendAnswer(A, { sdp, type: "answer" })`.
8. Hub gửi `ReceiveAnswer(B, { sdp, type: "answer" })` cho A.
9. Trong khi tạo offer/answer, mỗi bên forward mọi `SendIceCandidate`; Hub gửi lại `ReceiveIceCandidate(fromUserId, payload)` với đủ ba field candidate, sdpMid, sdpMLineIndex.
10. Khi hai peer có SDP và ICE khớp nhau, RTC chuyển sang `connected`.

## 9. Checklist trước khi test

- Frontend `.env` có `VITE_SIGNALR_HUB_URL=https://localhost:7000/callhub` (hoặc URL Hub thật).
- Hai tab dùng User ID số khác nhau, ví dụ `1001` và `1002`.
- Hub CORS cho phép đúng origin Vite.
- `ReceiveOffer` gửi **một object**, không gửi hai argument.
- `ReceiveAnswer` và `ReceiveIceCandidate` gửi **hai argument**.
- ICE candidate được forward nguyên vẹn, gồm `SdpMid`, `SdpMLineIndex`.
- Nếu test từ hai mạng khác nhau, cấu hình TURN server; STUN-only không đảm bảo vượt mọi NAT.

## 10. Ghi chú cải tiến contract

Contract frontend hiện tại có `RejectCall`, `SendAnswer`, `EndCall` dùng positional parameter, còn các method khác dùng DTO object. Hub mẫu trên giữ nguyên để tương thích.

Khi có thể cập nhật cả frontend và backend, nên chuẩn hóa mọi method thành một request object có `TargetUserId`. Khi đó contract sẽ dễ versioning, validation và logging hơn.
