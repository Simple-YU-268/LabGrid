# Calendar and reminders

[简体中文](../Calendar-and-Reminders.md) · [User guide](README.md)

Enable Experiment steps in Device push (本机推送) to open a round from a notification. Subscribe via iCal to see the plan in a system calendar. If both send reminders, a task may notify twice.

![Actual calendar timeline with scheduling conflict notices (demo data)](../wiki-calendar.png)

## View and change the schedule

On the monthly calendar, select a day; its tasks appear alongside on wide screens and below on narrow screens. Use Tab to enter the date grid, arrows to move a day or week, Home/End for Monday/Sunday, and Page Up/Down to change month or week.

1. Under Calendar (日历), filter project, experiment and task state. Timeline shows seven days; Month, Week and Day show specific dates. Choose All tasks to include completed work.
2. In Experiment → Workflow, set the Default reminder. Only select the update option to apply it to old steps that still inherit the default. Individually configured reminders remain.
3. To edit one step, choose More settings → Start reminder. Every round of that repeated step uses the setting.

## Postpone a step

Click a pending time or Postpone (延期) in Execution, select a new time, preview affected schedules and reminders, then confirm.

- **This round only:** keeps other times and warns if a successor would start before the prerequisite finishes.
- **Shift subsequent tasks:** preserves required waits and intervals, moving only related pending work.
- **Avoid conflicts:** searches available times in the same account without moving fixed appointments. Cross-midnight tasks appear on the affected dates. Other active experiments are checked even with a calendar filter.

Exclusive-equipment conflicts prevent a new or enlarged overlap. If a device is booked 10:00–10:20, another experiment may use it starting at 10:20, subject to attendance and dependencies. Preview Avoid conflicts or edit the time manually.

Workflow edits, branch activation, undo, restoration, imports and offline synchronization also check exclusive devices in all active experiments of the account. Existing conflicts may be preserved or reduced; resolve them as soon as practical. Attendance-only overlaps may be confirmed.

In Execution, open the experiment entry and select Undo last reschedule. Processed or separately changed rounds stay unchanged. Undo is hidden if the workflow changed or a strict-interval operation cannot be undone as a unit. Rescheduling does not alter templates or generate readings.

## Subscribe in a system calendar

> [!IMPORTANT]
> **Live ICS subscriptions require a continuously reachable HTTPS URL.** Deploy on a server with a public IP or VPS, a domain and trusted HTTPS, or use a secure public reverse proxy or tunnel. LAN- or VPN-only deployments can refresh only when the calendar client can reach that network; cloud-based fetchers such as iCloud generally cannot access private addresses. You can instead download a one-time ICS snapshot (no automatic updates) or use the in-app calendar. See the [deployment guide (Chinese)](../../deployment.md#已有反向代理或通过内网与-vpn-访问).

1. Open Calendar → Subscribe iCal (订阅 iCal). Select one experiment or all experiments, including later ones.
2. Select Editor workflows for custom checklists. Optionally include built-in batch plans or countdown due times.
3. Generate a subscription link and open it in your system calendar. If the app does not open automatically, copy the link and add it manually.
4. To change the scope later, update subscription content. System calendars refresh periodically; recent changes are authoritative in the app.

Only active experiments are included. Manual ICS export is a snapshot, not a live feed. Planning uses Beijing time; external calendars may display the device timezone. Keep the subscription URL private: anybody with it can read the selected schedule. Rotate it and resubscribe if exposed.

![Mobile iCal subscription settings, disabled (no real token)](../wiki-ics.png)

## Enable device push

1. On iPhone, open the site in Safari and Add to Home Screen. Enable Open as Web App if offered. Launch from the Home Screen and sign in.
2. On Today, open Account → Device push. Enable Experiment steps and/or Countdown, then allow notifications. Settings are per device; existing countdown preferences are retained.
3. Send a test notification. Disable both switches to stop device push.

Step reminders follow active workflows and their lead times. A step with No reminder does not notify. Pending notifications stop after pause, skip, completion or removal. Inactive branches and built-in batch guidance do not send step push.

For example, if a round at 16:00 has a 15-minute reminder and moves to 16:20 before 15:45, the server attempts push at 16:05. Notifications already handed to the operating system may still appear.

Opening a notification rechecks the account and current schedule. Pending rounds open their record form; completed or skipped rounds open history. Opening never completes a task. Continue an existing edit or open a new window; sign in or reconnect if needed.

## When a countdown expires

On Today → New timer, choose Countdown. An open workspace displays the experiment and timer even if the timer is collapsed, a record is open, or browser notification permission is absent. The browser may play a sound; disable Local sound in countdown settings if desired. Acknowledge the dialog to return, or end the timer to stop tracking overtime.

Countdowns continue when a page closes or the screen locks. Enable Countdown in Device push separately for background delivery and test it. The system notification opens the timer list. Sign in if the session has expired. From the offline page, reconnect and choose Reopen timer. On return, the app checks running, unacknowledged timers that expired within the last day.

Notifications contain generic wording. Server connectivity, device permissions, network and system settings affect delivery. Use Today or Execution to check tasks directly.

[FAQ and data recovery](FAQ.md) · [Back to the user guide](README.md)
