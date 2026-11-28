# The Journey owns the Payment Nudge setting of its member Trips

A Trip inside a Journey nudges only after the whole Journey ends, so the delay setting must belong to the Journey, not to each member Trip — a per-Trip switch that can be silently overridden would be a lie. We decided: while a Trip is in a Journey, the Journey's nudge setting (off / 3 days / 7 days after journey end) governs every member Trip, and the Trip's own Settings show its stored value read-only; the Journey Owner (its creator, a new `created_by_token` column on `journeys`, mirroring trips) ships it. Enabling nudges requires an end date on every relevant Trip — adding an undated Trip to a nudging Journey is allowed but pauses nudges until it's dated; removal or dissolution falls back to each Trip's stored setting, keeping per-Person Nudge Series history so an already-capped Person is never re-nudged.

## Considered Options

- Per-Trip settings with journey-level override or max-of-trips rules — rejected: two authorities for one email, and the owner's "off" would leak into shared digests.
- Gating Journey Wrapped by the same Journey Owner — rejected for now: Wrapped stays open to any member; only the nudge setting (which sends email to people) needs an owner.
