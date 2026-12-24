# Test Plan: Manually Testing Session Requests

This plan checks how a coachee asks their coach for a brand new session, and how the coach answers. Asking to move an existing session is Part 14 of `session_header_manual_testing.md`.

After every action, check **both people's windows**, without reloading. Results go in the PR, not in this plan.

> [!WARNING]
> With email on, this plan sends **real email**. Use only people who are both you, and check that before the first step. To check the screens alone, keep `RESEND_API_KEY=` blank; Part 6 can use a mock Resend (`RESEND_BASE_URL`).

## 1. Prerequisites

1. A backend with session requests and `GET /users/{user_id}/busy_times`, on a scratch database. Blank `SESSION_REMINDER_EMAIL_TEMPLATE_ID` if email is on.
2. Four logins, the first two side by side:

   | Person | Who |
   | --- | --- |
   | **C** | Coaches E and M in organization 1, and E again in organization 2. Default duration 45 minutes, notice 24 hours |
   | **E** | Coached by C in both organizations, and coaches nobody |
   | **M** | Coached by C **and** by D in organization 1, and coaches someone there |
   | **D** | A second coach, with a default duration of 30 minutes and notice of 2 days |

3. A colleague relationship in organization 1.
4. **B1**: a session between C and M, at least 3 days ahead.
5. Give C and E different profile time zones, so that at least one time below falls on another day for one of them.

"A free time" means one at least 2 days ahead when C has nothing booked, in the week on screen where possible.

## 2. Part 1: Asking

### Case 1.1: who can ask
Open the dashboard as each person.

**Pass:**
- C, E and M each have one button, `Schedule session`, looking the same.
- It opens `Schedule a session` for E and `New session` for C. For M it opens `New session` with their coaches listed (Case 1.8).
- Someone with only colleagues gets `New session`, with no coaches listed.
- As E, switch to an organization where nobody coaches them: the button goes. It never flashes while the organization loads.

### Case 1.2: ask
As E, choose `Schedule session`. Pick a free day and time, type a note, and choose `Send request`.

**Pass:**
- The dialog is titled `Schedule a session` and reads `45 minutes with <C's full name>`. There's no Coach choice.
- Until a day and time are picked, `Choose a date and time.` shows instead of the button.
- A toast reads `Request sent`, and focus returns to the button.
- **E's grid:** a dashed card on that day, in E's zone, with the time and length, C's name, `Session request` and `Waiting for <C's first name>`.
- **C's grid:** the same card in C's zone, with E's name and `Review`, and a message that stays: `<E's first name> asked for a session on <day> at <time>.` with `Review`.
- The `N sessions` count doesn't change for either.

### Case 1.3: from an empty day
As E, hover an empty day after the notice period, then click it. Then hover an empty day that's wholly inside it, and a past one.

**Pass:** `+ Schedule` appears on the first only, and `Schedule a session` opens with that day picked. As M, every day that isn't over offers it.

### Case 1.4: too soon
As E, pick a time 23 hours from now. Then set C's `Minimum notice` to `None`, reload as E and pick a time an hour from now. Put it back afterwards.

**Pass:** at first, `Choose a time at least 24 hours from now.` shows instead of the button. With `None`, the request can be sent.

### Case 1.5: the notice changes while the dialog is open
As E, pick a time 30 hours ahead. As C, set `Minimum notice` to `2 days`. As E, choose `Send request`.

**Pass:** a toast reads `That time is too soon. Choose a later one.` The dialog stays open with what was picked, and the hint soon says 2 days. Put it back afterwards.

### Case 1.5b: the coach gets busy while the dialog is open
As E, pick a free time. As C, schedule a session with someone else at that time. As E, choose `Send request`.

**Pass:** a toast reads `Your coach is busy then. Choose another time.` The dialog stays open with what was typed, and soon shows C busy then. `Request a new time…` on a session's page does the same.

### Case 1.6: more than one coach
Have D coach E too, for this case only. As E, open the dialog, and change `Coach` between C and D.

**Pass:** the length, the notice hint and the busy times follow the coach. Send one to D: only D sees it.

### Case 1.7: busy times
As E, pick B1's day, then B1's time, then a time that starts before B1 and runs into it, then a time when E has another session, then a free day, then a day more than 90 days ahead.

**Pass:**
- B1's day has a dot and lists the time with no name or title. At that time: `<C's first name> is busy then.`, and `Choose another time.` takes the place of `Send request`.
- Running into B1: `This will overlap with a time <C's first name> is not available.`, and it can't be sent either.
- E's own session: `You have another session then.`, and it can still be sent.
- No suggested time overlaps B1 or E's own sessions.
- The free day reads `Nothing booked for <C's first name> on <day>.`
- The far day reads `<C's first name>'s busy times aren't known this far ahead.`

### Case 1.8: as someone who also coaches
As M, open `Schedule session` from the header, then from an empty day.

**Pass:**
- The first step lists C and D under `Your coaches`, with `You send a request, and they accept it.`, then `People you schedule`. Someone M coaches who also coaches M is in both.
- Choose C: `Schedule a session` takes the dialog's place without a flicker. It names C, has no `Coach` choice, and keeps the empty day picked.
- `Choose someone else` goes back to the first step, on the same day.
- Send the request: C gets it, and M's focus returns to what opened the dialog. The same after Escape from either dialog.
- Choose someone M coaches instead: the usual steps, and the session is scheduled at once.
- With `Organization` on another one, the coaches aren't listed. Back on this one, they are.

## 3. Part 2: E's own request

### Case 2.1: change it
With a request waiting, open its card as E and choose `Change…`.

**Pass:**
- The popover reads `You asked for a session on <day> at <time>. Waiting for <C's first name>.`, then the note, `Withdraw` and `Change…`.
- The dialog opens on that day, time and note, and says `This replaces your request for <day> at <time>.` Close it: focus is on the card.
- Send another time. Both grids move the card, there's still one, and C's message comes back with the new time, even if C had closed it.

### Case 2.2: ask again from the button
With a request waiting, choose `Schedule session` as E.

**Pass:** the dialog says which request it replaces. Sending leaves one card in both grids.

### Case 2.3: withdraw
Open the card as E and choose `Withdraw`.

**Pass:** a toast reads `Request withdrawn`. The card goes from both grids and C's message with it. E's focus is on `Schedule session`. Choose it at once: the dialog doesn't say it replaces anything.

### Case 2.4: answered while E is busy with it
Have E open `Change…`, then have C accept.

**Pass:** E's dialog closes with `This request is no longer open.`, and nothing is sent.

## 4. Part 3: C answers

For each case, start with a new request from E, and leave E on the dashboard.

### Case 3.1: Review
As C, choose `Review` in the message.

**Pass:**
- The title is `<E's first name> asked for a session`, over one Requested card with the time range at 45 minutes, `You have no other session booked at this time.` and the note. The buttons are `Decline…`, `Choose another time…` and `Schedule <weekday> <time>`.
- The message goes. Escape changes nothing, and focus is on the card, which opens Review again.
- Reload: the card is there and the message doesn't return. In a new tab it does.
- Request B1's time: a warning names the person in B1 and its time, and `Schedule …` still works.

### Case 3.2: accept
Choose `Schedule …`.

**Pass:**
- **C:** a toast reads `Scheduled · <E> · <day> · <time> · 45 min`. An ordinary session card takes the request's place, and focus is on the week's title.
- **E:** the same session card, and a message that stays: `<C's first name> scheduled your session for <day> at <time>, as you asked.` with `OK`.
- `OK` sends one `/seen` request, and the message doesn't return after a reload. Closing it another way sends none, and it returns in a new tab.
- The session opens for both, with C's usual meeting link.

Accept another one with E signed out, then move that session as C. **Pass:** back on the dashboard, E's message names the new time and ends in `instead.` Do it again and cancel the session: E gets no message.

### Case 3.3: decline
Choose `Decline…`, type a message, choose `Back`, then `Decline…` again. Stop the backend and choose `Decline request`. Start it and send again. Repeat with no message.

**Pass:**
- What was typed is kept after `Back` and after the failure, which a toast explains.
- **C:** `Request declined`; the card and message go.
- **E:** the card goes, and a message that stays reads `<C's first name> declined your request for a session on <day> at <time>.`, with C's message below it. E can ask again.

### Case 3.4: pick another time
Choose `Choose another time…`.

**Pass:**
- New session opens with E's name and `Requested <day>, <time>`, the requested day and 45 minutes picked, and **no time chosen**. There's no Who step.
- Without a time, the last step reads `Choose a date and time to schedule.`
- Escape: the request is still open in both grids, and C's focus is on the card.
- Schedule another time. **C:** the usual toast, and the session replaces the request. **E:** the session, and a message: `<C's first name> scheduled a session for <day> at <time> instead.`, with the time C picked.
- Do it again and choose the requested time: E's message says `as you asked`.
- Do it again with `Repeat` on `Weekly`: one series, one message to E, and the request is gone.
- Do it again at B1's time, moving B1 to another time: both are saved.

### Case 3.5: the request changes under C
With Review open as C, have E change the request. Then with Review open again, have E withdraw it. Then with New session open from `Choose another time…`, have E withdraw it, and schedule as C.

**Pass:**
- `<E's first name> changed this request.`, then a message with the new time.
- `This request is no longer open.`
- The same words again, and **no session is created**.

### Case 3.6: several at once
Have E ask, then M.

**Pass:** C has one message, `2 session requests are waiting.`, and two cards. `Review` opens E's, the older. Answer it: the message comes back about M's.

### Case 3.6b: the organization is archived
Have E ask, and leave E's dashboard, C's Review and a second dialog of E's open. Archive the organization as a super admin, then, without reloading, try each of `Send request`, `Withdraw`, the coach's schedule button and `Decline request`.

**Pass:** each says `This organization is archived · It can't be changed` once, what was open closes, and nothing changes. The same goes for a request to move a session. Unarchive it afterwards.

### Case 3.7: the time passes
With C's notice at `None`, have E ask for a time 3 minutes ahead. Leave Review open as C.

**Pass:** at that time Review closes with `That time has already passed.`, and both cards and C's message go. E isn't told it was declined.

## 5. Part 4: Someone who is both

As M, in organization 1, ask C for a session. Have the person M coaches ask M for one.

**Pass:**
- M sees two cards: their own `Waiting for <C's first name>`, and one with `Review`.
- M's message is only about the one to answer.
- Each card does only its own thing: a popover with `Withdraw`, or Review.
- Have C decline while M's message is up: both messages show, and closing one leaves the other.
- After M answers, focus is on the week's title, not `Schedule session`.

## 6. Part 5: The grid

**Pass:**
- A request card can't be dragged and has no right-click menu.
- With a person filter on, a request from someone else is dimmed like a session.
- A week with only a request doesn't say there are no sessions, and still counts none.
- Go to another week and back: the card is there. A request for another week shows only there, and C's message still opens it.
- Switch organizations: the cards and messages of the other one go. Nothing from it flashes.
- As someone removed from the organization with a request waiting, C's answer explains who is no longer a member, and nothing is created.

## 7. Part 6: Emails and the link

Needs email on, or a mock Resend.

| Step | Pass |
| --- | --- |
| E asks | One email to C, about a minute later. E's changes within that minute send only one, with the last time. Withdrawing within it sends none |
| C declines with a message | One email to E, with the message |
| C accepts, or picks another time | Only the usual session email to each |

### Case 6.1: the link
Open `/dashboard?session_request=<id>` from C's email, in each of these states:

| State | Pass |
| --- | --- |
| Signed in, same organization | Review opens for that request, with no message behind it |
| Signed in, the request is in the other organization | The organization switches, then Review opens. Sign out and in: C is back in the organization they last picked themselves |
| Signed out | After signing in, Review opens |
| Already answered or withdrawn, or an id that doesn't exist | `This request is no longer open.`, and the organization doesn't change |
| Signed in as E | The same |
| Backend stopped, once the page has loaded and with the link followed in it | `Couldn't open the request · Try again`, never that it's no longer open |

Then, with the network slowed, follow a link to one request and open another's Review from its card before the link loads. Choose `Decline…` and type a message. **Pass:** Review doesn't change. Once it's closed, the linked request opens with an empty message. A link to the request already in Review does nothing. The same with `Schedule session` open instead of Review: it stays as it was, in the same organization, until it's closed.

**Pass, every time:** the address ends as `/dashboard`, and a reload doesn't open Review again.

## 8. Part 7: Phone, Dark and keyboard

Repeat 1.2, 2.1, 3.1, 3.2 and 3.4 at 360×740, in Light and in Dark.

**Pass:**
- `Schedule a session` is a sheet with the dashboard visible above it. Under its title, `45 minutes with <C's full name>` and the chosen time stay in place while it scrolls.
- No sideways scrolling, at 320 wide too. Every button in the week's row is round.
- The day strip has a dot on a day with only a request. Its card is in that day's list.
- Review's buttons are full width, with `Schedule …` on top. A message never covers a dialog's buttons.
- With a message showing, scroll the dashboard to the bottom on a day with a session, at 320, 390 and 820 wide: every button on the last card can be tapped.
- The dashed border and `Session request` are readable in Dark.

With the keyboard alone, ask as E and answer as C. **Pass:** each card is one stop, and focus is never lost when a card or dialog goes. A screen reader hears `<time>, 45 min, <name>, session request`, then `review` or `waiting for an answer`.

## 9. Older backend

Run against a backend without session requests.

**Pass:** E has no `Schedule session`, M's lists no coaches, no cards, and no request to `/coaching_session_requests`. Everything else works as before.
