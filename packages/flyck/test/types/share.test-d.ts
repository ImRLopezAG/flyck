// links — begin
import { describe, expectTypeOf, test } from "vite-plus/test";
import { share, type ShareResult } from "../../src/share/index";

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("share targets", () => {
  test("a route target is typed like a Link's", () => {
    // @ts-expect-error params are required for /notes/$id
    void share({ to: "/notes/$id" });
    void share({ to: "/notes/$id", params: { id: "42" }, title: "A note" });
    // @ts-expect-error /nope is not a route
    void share({ to: "/nope" });
    // @ts-expect-error `noteId` is not a param of /notes/$id
    void share({ to: "/notes/$id", params: { noteId: "42" } });
  });

  test("a URL and files are shared without a route, and not alongside one", () => {
    void share({ url: "https://example.com", files: ["/data/files/a.pdf"], excludedActivities: ["print"] });
    // @ts-expect-error a route and a url cannot both be shared
    void share({ to: "/notes", url: "https://example.com" });
  });

  test("it resolves to whether a target was picked and which", () => {
    expectTypeOf(share({ url: "https://example.com" })).resolves.toEqualTypeOf<ShareResult>();
    expectTypeOf<ShareResult>().toEqualTypeOf<{ completed: boolean; activity?: string | undefined }>();
  });
});
// links — end
