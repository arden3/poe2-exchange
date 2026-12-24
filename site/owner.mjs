const api = "https://api.github.com/repos/arden3/poe2-exchange/actions/";
export const lifetime = 8 * 60 * 60 * 1000;

// Keep the credential private. Callers can only start our fixed workflow or
// read the status of a run started by this session.
export function createOwner(request = fetch) {
  let token = "",
    expires = 0,
    timer;
  const runs = new Set();
  function clear() {
    clearTimeout(timer);
    token = "";
    expires = 0;
    runs.clear();
  }
  return async function command({ action, key, game, span, runId }) {
    if (Date.now() >= expires) clear();
    if (action === "clear") clear();
    if (action === "connect") {
      if (typeof key !== "string" || !/^github_pat_[a-zA-Z0-9_]+$/.test(key))
        throw Error("Invalid token format");
      clear();
      token = key;
      expires = Date.now() + lifetime;
      timer = setTimeout(clear, lifetime);
    }
    if (!token || ["connect", "clear", "state"].includes(action))
      return { expires };
    const dispatch = action === "dispatch";
    if (dispatch) {
      if (
        !["poe1", "poe2"].includes(game) ||
        !["24", "72", "max"].includes(span)
      )
        throw Error("Invalid update");
    } else if (action !== "status" || !runs.has(runId))
      throw Error("Invalid run");
    const session = token;
    const response = await request(
      api + (dispatch ? "workflows/update.yml/dispatches" : "runs/" + runId),
      {
        method: dispatch ? "POST" : "GET",
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2026-03-10",
        },
        body: dispatch
          ? JSON.stringify({ ref: "main", inputs: { history: span, game } })
          : undefined,
      },
    );
    if (token !== session) return { expires: 0 };
    if (!response.ok) {
      if (response.status === 401) clear();
      return { expires, error: response.status };
    }
    const result = response.status === 204 ? {} : await response.json();
    if (dispatch) {
      const id = result.workflow_run_id;
      if (!Number.isSafeInteger(id)) return { expires };
      runs.add(id);
      return { expires, runId: id };
    }
    return { expires, status: result.status, conclusion: result.conclusion };
  };
}
