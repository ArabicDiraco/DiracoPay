# Troubleshooting

| You see | Cause | What to do |
|---|---|---|
| iPhone: "Allow Local Network" | Permission off | Settings › Diro › Local Network on, then turn the gateway on |
| iPhone: "No Wi-Fi or Personal Hotspot" | No local network | Same Wi-Fi as the computer, or Personal Hotspot with the computer joined |
| iPhone: "Your network isn't working" | Internet or DNS down | Fix the connection, turn the gateway on again |
| iPhone: "Paused" | Diro left the screen | Open Diro, turn it on again; keep Diro open |
| Computer: "Too many attempts" | Rate limit | Wait 2 minutes |
| Computer: stuck on "Connecting" | Wi-Fi blocks devices from each other (guest network, client isolation) or a VPN | Use Personal Hotspot or another network; turn the VPN off on the computer |
| Codes differ on the two screens | Someone else's computer, or tampering | Tap "This wasn't me" on the iPhone; do not continue |
| Computer: bank closed, "phone offline" | Heartbeats stopped for 15 s | Check the iPhone is open and online, pair again |
| "Wireless is locked" | One failed pairing | Try again after the time shown (1 hour) |
| "Wireless is blocked" | Second failure in 30 days | The fraud team contacts the customer; earliest lift after 3 hours, at the latest 30 days |
| File "Refused" | Type, size, quota or duplicate | Only PDF, PNG, JPEG, HEIC, CSV up to 100 MB; delete received files to free space |
| File "Interrupted" | Connection dropped | It resumes after reconnecting; keep both screens open |

Server side: audit events carry a correlation id; search the logs for the pairing id (`gp_…`).
