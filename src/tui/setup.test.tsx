import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "ink-testing-library";
import { Setup } from "./setup.js";

const tick = () => new Promise((r) => setTimeout(r, 100));

type SetupField = {
  key: string;
  label: string;
  required: boolean;
};

const ALL_FIELDS: SetupField[] = [
  { key: "LINEAR_API_KEY", label: "Linear API Key", required: true },
  { key: "LINEAR_TEAM_ID", label: "Linear Team ID", required: true },
  { key: "LINEAR_PROJECT_ID", label: "Linear Project ID", required: false },
  { key: "LINEAR_LABEL_ID", label: "Linear Label ID", required: false },
  { key: "GITHUB_OWNER", label: "GitHub Owner", required: true },
  { key: "GITHUB_REPO", label: "GitHub Repo", required: true },
  { key: "GITHUB_TOKEN", label: "GitHub Token", required: true },
];

describe("Setup", () => {
  it("renders setup prompt when no env vars are provided", () => {
    const onDone = vi.fn();
    const { lastFrame } = render(
      <Setup env={{}} onDone={onDone} />,
    );

    const frame = lastFrame()!;
    expect(frame).toContain("Setup");
    expect(frame).toContain("Linear API Key");
  });

  it("shows which fields are missing", () => {
    const onDone = vi.fn();
    const { lastFrame } = render(
      <Setup
        env={{ LINEAR_API_KEY: "key-1", LINEAR_TEAM_ID: "team-1" }}
        onDone={onDone}
      />,
    );

    const frame = lastFrame()!;
    // Should be prompting for the next missing required field
    expect(frame).toContain("GitHub Owner");
  });

  it("skips fields that already have values", () => {
    const onDone = vi.fn();
    const { lastFrame } = render(
      <Setup
        env={{
          LINEAR_API_KEY: "key-1",
          LINEAR_TEAM_ID: "team-1",
          GITHUB_OWNER: "myorg",
          GITHUB_REPO: "myrepo",
          GITHUB_TOKEN: "ghp_xxx",
        }}
        onDone={onDone}
      />,
    );

    // All required fields present — should show optional fields or call onDone
    const frame = lastFrame()!;
    // Should be on an optional field or done
    expect(frame).not.toContain("Linear API Key");
  });

  it("calls onDone with complete config after all fields entered", async () => {
    const onDone = vi.fn();
    const { stdin } = render(
      <Setup
        env={{
          LINEAR_API_KEY: "key-1",
          LINEAR_TEAM_ID: "team-1",
          GITHUB_OWNER: "myorg",
          GITHUB_REPO: "myrepo",
          GITHUB_TOKEN: "ghp_xxx",
        }}
        onDone={onDone}
      />,
    );

    // Optional fields — press Enter to skip each, then done
    // LINEAR_PROJECT_ID
    stdin.write("\r");
    await tick();
    // LINEAR_LABEL_ID
    stdin.write("\r");
    await tick();

    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        LINEAR_API_KEY: "key-1",
        LINEAR_TEAM_ID: "team-1",
        GITHUB_OWNER: "myorg",
        GITHUB_REPO: "myrepo",
        GITHUB_TOKEN: "ghp_xxx",
      }),
    );
  });

  it("collects user input for missing required fields", async () => {
    const onDone = vi.fn();
    const { stdin } = render(
      <Setup env={{}} onDone={onDone} />,
    );

    // Fill in required fields one by one
    // LINEAR_API_KEY
    stdin.write("lin_key_123");
    await tick();
    stdin.write("\r");
    await tick();
    // LINEAR_TEAM_ID
    stdin.write("team-abc");
    await tick();
    stdin.write("\r");
    await tick();
    // LINEAR_PROJECT_ID (optional, skip)
    stdin.write("\r");
    await tick();
    // LINEAR_LABEL_ID (optional, skip)
    stdin.write("\r");
    await tick();
    // GITHUB_OWNER
    stdin.write("myorg");
    await tick();
    stdin.write("\r");
    await tick();
    // GITHUB_REPO
    stdin.write("myrepo");
    await tick();
    stdin.write("\r");
    await tick();
    // GITHUB_TOKEN
    stdin.write("ghp_token_456");
    await tick();
    stdin.write("\r");
    await tick();

    expect(onDone).toHaveBeenCalledWith({
      LINEAR_API_KEY: "lin_key_123",
      LINEAR_TEAM_ID: "team-abc",
      LINEAR_PROJECT_ID: "",
      LINEAR_LABEL_ID: "",
      GITHUB_OWNER: "myorg",
      GITHUB_REPO: "myrepo",
      GITHUB_TOKEN: "ghp_token_456",
    });
  });

  it("does not allow skipping required fields", () => {
    const onDone = vi.fn();
    const { stdin, lastFrame } = render(
      <Setup env={{}} onDone={onDone} />,
    );

    // Try to skip LINEAR_API_KEY (required) by pressing Enter with empty input
    stdin.write("\r");

    const frame = lastFrame()!;
    // Should still be on LINEAR_API_KEY, showing an error or not advancing
    expect(frame).toContain("Linear API Key");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows required indicator for required fields", () => {
    const onDone = vi.fn();
    const { lastFrame } = render(
      <Setup env={{}} onDone={onDone} />,
    );

    const frame = lastFrame()!;
    expect(frame).toContain("required");
  });

  it("shows optional indicator for optional fields", () => {
    const onDone = vi.fn();
    const { lastFrame } = render(
      <Setup
        env={{
          LINEAR_API_KEY: "key-1",
          LINEAR_TEAM_ID: "team-1",
          GITHUB_OWNER: "myorg",
          GITHUB_REPO: "myrepo",
          GITHUB_TOKEN: "ghp_xxx",
        }}
        onDone={onDone}
      />,
    );

    const frame = lastFrame()!;
    expect(frame).toContain("optional");
  });
});
