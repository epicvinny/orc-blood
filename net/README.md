# net

Many players in one world, with the smallest delay that a line allows: what one does oneself is there at once, others are shown one step of the server and one picture after their message came.

A game for one needs none of this and pays nothing for it.

- **`net`**: pure Blood, `caps: []`, no clock and no socket. The server's zone, the page's player, the messages between them, and a pretended line for tests. The same code runs on both sides.
- **`serve`**: the program around the zone: a socket, a clock, sixty steps a second. Never in a page.
- The page carries the bytes (`engine/cli/CONTRACT.md`, "Others, over a line").

## A game

Three packages: `game` has the rules and draws them, `server` is three lines, and both use the same `net.World`.

```blood
// game/yard.blood: the rules. The server and every page hold them, and nothing in here knows which of them it is.
pub struct Yard { all: Vec<Body>, here: Vec<bool>, .. }
impl net.World for Yard { .. }

// game/game.blood
pub struct Play { us: net.Online<Yard>, .. }
impl kit.Game for Play {
    fn online() -> bool { true }
    fn start(seed: u64, _level: u32) -> Self { Play { us: net.online<Yard>(seed), .. } }
    fn wire(mut g: Self, how: kit.Wire) { g.us.wire(how) }
    fn from_server(mut g: Self, bytes: [u8]) { g.us.hear(bytes) }
    fn to_server(mut g: Self, mut out: std.bytes.Bytes) { g.us.say(mut out) }
    fn step(mut g: Self, i: kit.Input, mut s: kit.Sound) { g.us.step(net.order(i.now.held, g.eye.yaw, g.eye.tilt)) }
    // draws g.us.c.world; oneself is g.us.c.me, and is drawn at its place plus g.us.c.slip
}
```

`example/` beside this file is a whole one in the engine's repository. **Alone, the page's own world decides:** the same `act` and `turn` as on a server, with no message, no second world and no step of delay. To see it as with others, a play begins with `wire 80ms jitter 20ms loss 5%`: then the orders and views go to a zone in the same page and back, over a pretended line that is that bad, the same every time.

### `net.World`

| Function | What it is for |
|---|---|
| `rules()` | Name and version. Who has others isn't let in |
| `bodies()` | How many there can be, 4096 at most. The first are the players, one for each seat |
| `begin(seed, decides)`, `enter`, `leave`, `rest`, `here`, `at` | An empty world; somebody comes, goes, or stands without a player |
| `act(who, order)` | One step of one body by its order. **It changes only this one.** What it does to others goes into a list |
| `turn()` | The step of everything else, and that list. On the server only |
| `forget()` | Empties the list on a page, which never decides a blow |
| `seen(who, fields)` | What others see of a body, rounded: `f.place(mut b.at.x, -24.0, 24.0, 0.01)`. One function for writing and reading |
| `own(who, exact)` | **All** that the body's next step depends on, to the bit. What is forgotten here comes back as a correction every second |

Taking down a view must leave the body alone. When a field stands for something richer, such as a flag for which stone a walker stands on, put it back **only** if `fields.restores()` in `seen` or `exact.restores()` in `own`. A flag in the view must never replace the stone on the server.

In a test compare `net.snapshot(mut page, who) == net.snapshot(mut server, who)` after the same orders. This compares every word of `own`. To try a correction, `net.carries(mut server, mut page, who)` puts those words through the line and into the page.

Three things make a game feel right:

- **Send where somebody looks, never how far he turned.** An order that is lost then turns nobody for good.
- **A blow that lands asks where the other was when the striker saw him:** `net.Past` keeps the last steps, and `order.back` says how many. The server allows 7 (117 ms) at most and never more than the line of that player really is long.
- **Show a blow at once, and its hit when the server says so.**

## The server

```blood
// server/main.blood
namespace server
pub fn main() -> u8 { provide { std.sys.Host } { serve.program<game.Yard>() } }
```

```blood
// server/package.blood
Package {
    name: "server"
    entry: "server.main"
    caps: [.Net, .Clock, .Random, .Stdio, .Env]
    deps: [Dep { name: "serve", caps: [.Net, .Clock, .Random, .Stdio, .Env] }, Dep { name: "net" }, Dep { name: "game", allow_ffi: true }]
}
```

Write `"server"` into `members` of `workspace.blood`, and then: `orc serve` builds both, starts the server on 127.0.0.1 and opens two windows. `orc help serve` has the rest. The server prints one line of JSON a second: how long its steps took, how late they were, bytes, orders, refusals.

To choose both ports, use `orc serve --port 8000 --server-port 8001`. The page is then on 8000 and the game on 8001. Only a native server started with `--udp` also binds a datagram socket. Its own `--port` then sets the number for both protocols.

**It hears only this computer.** To play over the net it needs a name, a certificate and a program in front of it that speaks TLS; the engine has none of that, and nobody has tried it there yet.

## How it works

- **Each player's body is stepped by that player's own orders**, in their order and each once: never guessed, never twice. So the page can step it at once by the same function, and both come to the same bits. The server says a checksum with each view; only when that is another one the page asks for the whole state, puts it back, and makes its open orders again. What is left of the difference glides away within some steps (`slip`).
- **Orders go out in every step, with all of those that the server hasn't confirmed.** A lost message costs nothing as long as one of the next arrives.
- **Nobody gains time:** a player has as many steps as have passed, and a bank of 8. More messages don't make one faster. After 10 steps without an order the body acts with empty hands.
- **Others** are shown at their newest state, carried on by one step, and no later than the line makes it. When a message is late they go on as they went.
- **A view** has the 32 nearest within 60 m, as changes against the last one that the page confirmed, in 1100 bytes at most. Those further off come less often.
- **Whoever loses the line** keeps the seat for 30 s and the body for 5; a key that only that page has brings them back.
- **What comes in is never trusted.** An order has keys, a direction and a place pointed at, and no word for a hit, a position or a time.

## Trying it without a net

```blood
let p = net.party<Yard>(1, 4)                                   // a zone with four seats
let _ = p.joins(net.Like { delay: 75.0, jitter: 20.0, loss: 0.05 }, 0)
p.until(10 * 1000000, { n, c => net.order(0, 0.0, 0.0) })       // ten seconds, in some milliseconds, always the same
assert p.guests[0].c.felt.mended == 0                            // nobody was put back
```
