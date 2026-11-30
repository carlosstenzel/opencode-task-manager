import { Plugin } from "@opencode/plugin"

// The native `todowrite` tool needs no server-side counterpart: the GUI reads the tool calls
// already present in each session's message list. This entry only lets the plugin load cleanly.
export default Plugin.define({
  id: "task-manager",
  setup() {},
})
