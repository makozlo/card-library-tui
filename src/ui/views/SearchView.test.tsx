import { test, expect } from "bun:test";
import { SearchView } from "./SearchView.tsx";
import {
  renderView,
  rawCard,
  stubClient,
  testDatabase,
} from "./test-support.tsx";

test("search results are visible in the rendered frame", async () => {
  const view = await renderView(
    <SearchView
      db={testDatabase()}
      client={stubClient([
        rawCard({ id: "id-1", name: "Lightning Bolt" }),
        rawCard({ id: "id-2", name: "Lightning Helix" }),
      ])}
      setStatus={() => {}}
    />,
  );

  await view.mockInput.typeText("lightning");
  view.mockInput.pressEnter();
  await view.waitForText("Lightning Bolt");

  expect(view.frame()).toContain("Lightning Bolt");
  expect(view.frame()).toContain("Lightning Helix");
  view.destroy();
});
