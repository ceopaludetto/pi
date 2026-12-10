# @ceo.paludetto/pi-starship

A one-line footer for pi in the style of the [starship](https://starship.rs) prompt. It shows the starship prompt for the
working directory on the left and the model and token usage on the right.

## Layout

The order of the modules on each side comes from
`~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json`. Without the file, the footer uses this layout:

```json
{
	"left": ["starship"],
	"right": ["model", "tokens"]
}
```

| Module         | Shows                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `starship`     | The first line of `starship prompt` for the working directory                                                                          |
| `model`        | The model name, its provider and the thinking level                                                                                    |
| `tokens`       | Input and output tokens and cost of the branch, context usage (`10.5%/1.0M`) and the cache hit rate of the latest response (`⚡︎94.3%`) |
| `working`      | A spinner while the agent runs. It replaces pi's working row, which is hidden while the module is in the layout                        |
| `status:<key>` | The text another extension published with `ctx.ui.setStatus(key, text)`                                                                |

A status module renders nothing while its extension has no status, so it can stay in the layout. For example, this puts
the status of an extension that calls `ctx.ui.setStatus("rex", ...)` next to the model:

```json
{
	"right": ["status:rex", "model", "tokens"]
}
```

`horizontalPadding` (default `0`) sets the spaces on each side of the footer. Use the same value as pi-prompt's
`horizontalPadding` to align the footer with the prompt.

When the file is invalid, pi-starship shows a warning and uses the default layout. The settings are read when a session
starts; run `/reload` after changing them.
