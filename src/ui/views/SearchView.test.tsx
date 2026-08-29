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

test("pressing i toggles an image preview panel for the selected card", async () => {
  const view = await renderView(
    <SearchView
      db={testDatabase()}
      client={stubClient([rawCard({ id: "id-1", name: "Lightning Bolt" })])}
      setStatus={() => {}}
    />,
  );

  await view.mockInput.typeText("lightning");
  view.mockInput.pressEnter();
  await view.waitForText("Lightning Bolt");

  view.mockInput.pressKey("i");
  // rawCard() has no image_uris, so the preview fails fast with no network
  // or ImageMagick involved — that's the observable "panel opened" signal.
  await view.waitForText("No image available");
  expect(view.frame()).toContain("No image available");

  view.mockInput.pressKey("i");
  await view.waitForTextGone("No image available");
  expect(view.frame()).not.toContain("No image available");
  view.destroy();
});
