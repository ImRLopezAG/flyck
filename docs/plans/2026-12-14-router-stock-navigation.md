# Router and stock navigation compatibility

Start at 69074168. Keep the workspace patches available for development. A consumer installing Flyck must be able to use stock Nitro 0.6 APIs.

- U1. Reconcile rapid stack changes and back events in the native adapter, preserve the return path for cold links and respect reduced motion during interactive gestures. Test command ordering, cancellations and stock behavior.
- U2. Resolve each tab layout against its own route ancestry, including optional segments. Test omitted and present parameters and distinct nested or sibling outlets.
- U3. Compare patched APIs with installed stock dependencies. Guard extensions at their call sites, use stock equivalents where available and document remaining native differences. Check the packed framework in isolation.

Review the combined diff and run focused checks only. Ship a changeset and a child PR against rollout/alpha-framework for #98. Native verification and CI belong to integration.
