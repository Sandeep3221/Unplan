# Product

Unplan is a hyperlocal social experience platform that helps people discover, host, and join real-world activities such as biking, adventure treks, music jams, sports, social meetups, photography walks, travel carpools, food tastings, workshops, local events, and volunteering. North Bengal is the initial launch region, with brand and data structures designed for broader geographical expansion.

## Implemented Capabilities

- **Public Landing, Host Profiles & Experience Details:** Visitors can explore illustrative previews on the landing page, view public host profiles (`/users/[username]`) showing public identity and upcoming hosted plans, and open public shareable experience pages (`/experiences/[slug]`) with full descriptions, schedules, confirmed participant counts, availability, Web Share / clipboard sharing, and contextual participation controls. Exact meeting points remain restricted to the host and `CONFIRMED` participants.
- **Authentication & Onboarding:** Members can register, verify email via OTP, sign in with email or Google (when configured) with safe `?next=` return redirects, recover passwords, complete three-step onboarding (display name/username, home town, interests), and manage their profile.
- **Experience Hosting (5-Step Wizard):** Onboarded members can create drafts, save incomplete drafts at any step, upload/replace/remove cover photos in Neon Object Storage, preview details, and publish experiences (`SPONTANEOUS`, `PLANNED`, `ORGANIZED`; `INSTANT` or `APPROVAL_REQUIRED`).
- **Discover & Explore:** Members can browse upcoming published experiences prioritized for their home town (`Discover`) or across all supported towns (`Explore`) with category navigation, format filters, date timeframe filters, keyword search, sorting, pagination, real confirmed counts/avatars, and functional bookmarking.
- **Participation & Bookmarks:** Authenticated members can join `INSTANT` experiences, send optional introduction messages to `APPROVAL_REQUIRED` experiences, withdraw pending requests or leave confirmed experiences before they start, rejoin after withdrawing (`WITHDRAWN`), save/unsave published experiences, and unlock exact meeting details once confirmed.
- **Communities & Local Clubs:** Onboarded members can create `PUBLIC` or `PRIVATE` local clubs (`/communities/new`), discover clubs by town/category/visibility (`/home/communities`), join public clubs immediately or send intro requests to private clubs, collaborate via a chronological feed (text, photo posts, pinned announcements, likes, comments), manage moderators/members, archive inactive clubs, and host club-affiliated experiences (restricting private club experiences exclusively to active club members).
- **My Activities & Host Management:** Members manage their activities across `Hosting` (filterable by `All`, `Drafts`, `Upcoming`, `Ongoing`, `Past`, `Cancelled`, plus a mobile-friendly participant management sheet to approve/decline requests with capacity checks and remove participants), `Going` (confirmed upcoming/past plans with unlocked meeting points), `Requests` (pending and resolved requests), and `Saved` (bookmarked plans).

## Upcoming Phases

Messaging, direct chats, realtime updates, notifications, followers, payments/ticketing, maps, and ranking algorithms belong to upcoming phases.
