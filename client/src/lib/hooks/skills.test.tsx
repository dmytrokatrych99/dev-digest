import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useSkills, useUpdateSkill, useRestoreSkillVersion } from "./skills";

afterEach(cleanup);

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const SKILL = {
  id: "s1",
  name: "assertion-quality",
  description: "Assert on outcomes",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 2,
  evidence_files: null,
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => (init?.method ? SKILL : [SKILL]),
    })),
  );
});

describe("skills hooks", () => {
  it("useSkills GETs /skills", async () => {
    const { result } = renderHook(() => useSkills(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([SKILL]));
    expect(vi.mocked(fetch).mock.calls[0]![0]).toContain("/skills");
  });

  it("useUpdateSkill PUTs the patch to /skills/:id", async () => {
    const { result } = renderHook(() => useUpdateSkill(), { wrapper });
    result.current.mutate({ id: "s1", patch: { body: "# Changed" } });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(url).toContain("/skills/s1");
    expect(init!.method).toBe("PUT");
    expect(JSON.parse(init!.body as string)).toEqual({ body: "# Changed" });
  });

  it("useRestoreSkillVersion POSTs the version to /skills/:id/restore", async () => {
    const { result } = renderHook(() => useRestoreSkillVersion(), { wrapper });
    result.current.mutate({ id: "s1", version: 1 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(url).toContain("/skills/s1/restore");
    expect(JSON.parse(init!.body as string)).toEqual({ version: 1 });
  });
});
