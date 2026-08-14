# WebRTC 1-1 Video Call Demo (React + TypeScript + Vite + SignalR)

Frontend demo hoc WebRTC: goi video 1-1, dung SignalR lam kenh signaling,
STUN public cua Google, khong Authentication, khong Database.

## 1. Cai dat & chay

```bash
npm install
cp .env.example .env   # roi sua VITE_SIGNALR_HUB_URL tro dung Hub cua ban
npm run dev
```

`VITE_SIGNALR_HUB_URL` phai tro toi endpoint Hub ben ASP.NET Core, vi du
Backend co `app.MapHub<CallHub>("/hubs/call");` chay o `https://localhost:7000`
thi set: `VITE_SIGNALR_HUB_URL=https://localhost:7000/hubs/call`.

Mo 2 tab trinh duyet (hoac 2 may khac nhau), moi tab nhap 1 User ID khac
nhau (VD: `alice` va `bob`) de test goi cho nhau.

## 2. Cau truc thu muc

```
src/
+-- components/       # UI thuan (dumb components), khong chua logic nghiep vu
|   +-- VideoPlayer.tsx
|   +-- CallControls.tsx
|   +-- CallStatusBanner.tsx
+-- hooks/
|   +-- useCall.ts     # "Bo nao": noi SignalRService <-> WebRTCService <-> Store
+-- pages/
|   +-- CallPage.tsx    # Lap rap UI + hook thanh 1 trang hoan chinh
+-- services/
|   +-- SignalRService.ts  # Chi lo van chuyen tin hieu (signaling transport)
|   +-- WebRTCService.ts   # Chi lo logic WebRTC thuan (RTCPeerConnection...)
+-- store/
|   +-- useCallStore.ts    # Zustand store cho state UI (status, mic, camera...)
+-- types/              # Toan bo type dung chung, khong any
+-- utils/
|   +-- webrtcConfig.ts  # Cau hinh STUN server
+-- App.tsx              # Chi render <CallPage /> (khong chua logic)
```

## 3. Backend Hub can expose method / event gi?

### Method Hub nhan tu Client (Client -> Hub, dang `connection.invoke(...)`)

| Method             | Tham so                       | Muc dich                          |
| ------------------ | ----------------------------- | --------------------------------- |
| `CallUser`         | `targetUserId`                | A muon goi B                      |
| `AcceptCall`       | `callerId`                    | B dong y nhan cuoc goi tu A       |
| `RejectCall`       | `callerId`                    | B tu choi cuoc goi tu A           |
| `SendOffer`        | `targetUserId, { sdp, type }` | Gui SDP Offer                     |
| `SendAnswer`       | `targetUserId, { sdp, type }` | Gui SDP Answer                    |
| `SendIceCandidate` | `targetUserId, candidate`     | Gui 1 ICE candidate (Trickle ICE) |
| `EndCall`          | `targetUserId`                | Ket thuc cuoc goi                 |

### Event Hub gui VE Client (Hub -> Client, dang `Clients.Client(...).SendAsync(...)`)

| Event                 | Tham so                 | Khi nao ban ra                          |
| --------------------- | ----------------------- | --------------------------------------- |
| `IncomingCall`        | `callerId`              | Khi co nguoi goi B                      |
| `CallAccepted`        | `remoteUserId`          | Bao cho A biet B da Accept              |
| `CallRejected`        | `remoteUserId`          | Bao cho A biet B da Reject              |
| `ReceiveOffer`        | `fromUserId, offer`     | Chuyen tiep Offer tu A sang B           |
| `ReceiveAnswer`       | `fromUserId, answer`    | Chuyen tiep Answer tu B sang A          |
| `ReceiveIceCandidate` | `fromUserId, candidate` | Chuyen tiep ICE candidate qua lai       |
| `CallEnded`           | `fromUserId`            | Bao phia con lai biet cuoc goi ket thuc |

Backend Hub ve ban chat chi can **map userId -> ConnectionId** (luu trong
`ConcurrentDictionary` tinh, khong can Database) roi **forward nguyen van**
cac payload tren cho dung nguoi nhan. Toan bo "tri thong minh" WebRTC nam
o Frontend.

## 4. Luong hoat dong tom tat

1. **A bam Call** -> FE goi `CallUser(B)` qua SignalR (chua xin mic/cam voi).
2. **B nhan `IncomingCall`** -> UI chuyen "ringing", hien Accept/Reject.
3. **B bam Accept** -> goi `AcceptCall(A)`.
4. **A nhan `CallAccepted`** -> A moi `getUserMedia()`, tao
   `RTCPeerConnection`, `addTrack()`, `createOffer()`, `setLocalDescription()`,
   roi gui Offer qua `SendOffer`.
5. **B nhan `ReceiveOffer`** -> B cung `getUserMedia()`, tao
   `RTCPeerConnection`, `addTrack()`, `setRemoteDescription(offer)`,
   `createAnswer()`, `setLocalDescription(answer)`, gui lai qua `SendAnswer`.
6. **A nhan `ReceiveAnswer`** -> `setRemoteDescription(answer)`.
7. Song song tu buoc 4-6: moi khi trinh duyet tim duoc ICE candidate moi
   (su kien `onicecandidate`), no gui ngay qua `SendIceCandidate` (Trickle
   ICE) -- ben nhan goi `addIceCandidate()`.
8. Khi du SDP + ICE candidate khop nhau, `connectionState` chuyen
   `"connected"` -> UI chuyen "in-call", video 2 ben tu dong chay P2P.
9. Bam **End Call** o bat ky ben nao -> gui `EndCall`, ca 2 ben
   `peerConnection.close()` + dung track + reset state.

## 5. Gioi han cua ban demo (theo dung yeu cau de bai)

- Chi STUN, chua co TURN -> neu 1 trong 2 ben o sau Symmetric NAT (mang
  cong ty/di dong kho tinh), ket noi P2P co the that bai. Khac phuc bang
  cach them TURN server vao `ICE_SERVERS` trong `utils/webrtcConfig.ts`.
- Chi ho tro goi 1-1, chua ho tro nhom.
- Khong Authentication: User ID do nguoi dung tu nhap, khong xac thuc.
- Khong luu lich su cuoc goi.
