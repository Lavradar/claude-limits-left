# limits-left

A Claude Code mod that keeps your remaining usage limits on screen, so you don't have to open the Usage menu.

- **Above the prompt:** a bar for each limit window (5-hour, weekly) with the share left and the time until it resets, colored green / yellow / red.
- **Status line:** the same figures in one line, counting down every minute.
- **Warnings:** a toast when a window drops below 20% and again below 5%.
- **`/limits`:** hides or shows the bar and prints the current figures.

The figures are the ones Claude's API reports with each reply, so they appear after Claude's first answer in a session, and only when you're signed in with a Pro or Max subscription. They are percentages of each window; a prepaid credit balance is not reported.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install limits-left --marketplace Lavradar/claude-limits-left
```

Answer `y` to add the marketplace, then pick a scope (user scope makes it load in every session).

From a shell:

```bash
claude plugin install limits-left --marketplace Lavradar/claude-limits-left
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Lavradar/claude-limits-left`, then **Add plugin**. A mod installed from a terminal at the user scope also loads in the desktop app's Code tab.
