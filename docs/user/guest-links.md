# Guest links

A guest link lets up to 8 teammates follow one thread in their browsers and ask the agent questions,
with no account, and work with you on the thread's [board](#see-the-room-as-a-board), which you can
also use on your own before you share. For people you work with every day, share with a [team](./teams.md) instead. They see your messages and the agent's replies as they stream. Each message they
send waits until you send or dismiss it, unless you let a guest
[send without asking](#let-a-guest-send-without-asking).

## Share a thread

Guest links are a beta. Turn on **Settings → Labs → Guest links** for the machine that runs the
thread. They also need [Tinkjam Connect](./remote-access.md): sign in and link that machine, because the
link points at its Tinkjam Connect address. The machine must stay online while the guest uses it.
While the setting is off, every guest link on that machine stops working; links that have not
expired work again when you turn it back on.

1. Right-click the thread in the sidebar and choose **Share with guests**. It is also in the thread
   menu and the command palette.
2. Choose how long the link lasts: 1 day, 7 days or 30 days. Copy the link and send it to the
   people you want in the thread. Anyone who has the link can join until 8 people have, so send it
   only to them. Each person picks a
   name no one else on the link uses, and opening the link again in the same browser takes them
   back to the thread. The link opens in the hosted Tinkjam app when your server is
   [set up for one](#where-the-link-opens), and on your machine's Tinkjam Connect address otherwise.
3. When a guest sends a message, it appears at the end of the thread under their name and the
   sidebar shows **Request**. Choose **Send** to run it as a normal turn, or **Dismiss**. Files they
   attached show with the message, and **Send** includes them. The agent is told which guest wrote
   each message you send.

The thread header names who has joined. On web, click the names to see who has the thread open
right now.

To invite someone later, choose **Share with guests** again and **Show link**: it is the same link.
The dialog says when the link ends, and asks you to extend it once it has less than 6 hours left. **Extend link**
makes it last 1, 7 or 30 days from now, and everyone on it stays. An extended link is given out
in full: a [short readable link](#where-the-link-opens) you sent earlier still works until the
link's first end, but not after it.

Choose **Stop sharing**, in the thread header or the share dialog, to end the link for everyone at
once. **Replace link** in the dialog ends it too and makes a new one: pick how long the new link
lasts, the first choice being as long as the old one did. Archiving the thread or unlinking the
machine from Tinkjam Connect also ends it. If anyone has joined, Tinkjam asks you to confirm before it
stops sharing or replaces the link. You can send or dismiss guest messages from the mobile app.

## See the room as a board

On web, every thread has a board: choose **Open board** in the thread's menu or the command
palette, or **Board** in a shared thread's header. The board is where the room works: the
thread, each guest, and every [agent box](#agent-boxes) appear as cards you can drag, with what
each guest has waiting for you, and you can add notes.

To start a new board from a layout, open the arrow beside **New board** on Boards, or **New board
from template…** in the command palette: **Plan a feature**, **Bug bash**, **Design review** and
**Retro** come with sections, placeholder notes to fill in and lines into the agent box. **Research
with agents** and **Build with agents** also add named agent boxes and a page; their boxes
start empty and use your default model unless you pick another. **Blank** is the default,
and **New board** itself still makes a blank board in one click.

To add a layout to a board you already have open, choose **Add from template…** in the board menu
or command menu. Try **Brainstorm**, **2×2 priorities**, **Affinity map** or **User journey** for a
workshop. The new cards are selected together and you can undo the addition in one step.

You can plan on a board before inviting anyone. A thread you have not shared opens on an empty
board, kept on the thread from your first change, and its header says **Not shared**. Everything
that needs no guest works there: cards, lines, colours, comment threads, agent boxes running on
your agent, and pages. **Share** in the board's header opens the same dialog as **Share with
guests**, to make, extend, replace or stop the link or clear the board. Once shared, the header names who
joined (click the names to manage guests) and has **Stop sharing**. The thread's card says when your agent is
working, and a guest's agent gets a card as soon as it starts a turn
[on their machine](#your-turns-show-in-the-room). Scroll or drag the empty board to move, and
hold Ctrl or Cmd while scrolling, or pinch, to zoom towards the pointer. Double-click the empty
board to add a note there and start writing in it. With a note or task selected, or while writing
in one, Ctrl+Enter (Cmd+Enter on a Mac) or the **+** on its right edge adds the next one beside it
in the same colour, ready to type. Hold Alt (Option on a Mac) as you start dragging notes, tasks or
links to drag copies of them instead, leaving the originals and their lines where they are. A card added from the toolbar is ready to type
in too. A note or task lands in the middle of the view (or the section you selected), just beside
whatever is already there; other cards go where you are working: into the section you selected,
last pointed at, or last added or picked a card in, or else as near the middle of the view as there
is room. Right-click the board, a card or a selection for what you can do there (Shift+F10 or the
Menu key does the same for the selected card). When cards are
small on screen, the buttons on a note's header fold into one **…** menu, so the rest of the
header is free to grab.

With two or more cards selected, **Align** in the selection's bar lines them up by their left,
right, top or bottom edges or their middles, or spaces three or more out with even gaps. Alt+D,
Alt+W, Alt+S and Alt+H (Option on a Mac) align right, top, bottom and horizontal centres, and
Alt+Shift+H and Alt+Shift+V space them out. Ctrl+F (Cmd+F on a Mac) on the board opens the
command menu to find a card by its words: pick one to go to it and select it.

Everyone with the board open sees the others' pointers on it, each with its owner's name. Yours
shows only while your pointer is over the board. A card someone is dragging or resizing moves for
everyone as they do it, outlined in their pointer's colour. Click a name on a pointer, or **Follow** on a
guest's card, to see what they see as they move around; panning or zooming yourself, or **Stop
following**, ends it. On a board in the cloud, **Bring everyone here** in the list of who is on the
board asks everyone else to come to your view: each of them chooses to go or not, and Esc stops
following.

Besides notes, add a **Task**, which anyone can tick off and assign to someone in the room, or a
**Link**: type or paste an address, or paste one on the board or into an empty note. A link to a
GitHub pull request, issue or file shows as its repository and number or path, and **Open**
opens it in a new tab; Tinkjam does not load the page. Paste an image or GIF, or drop image
files, and each becomes an image card at its own shape, several dropped together in a row;
resizing keeps the shape. Only boards in the cloud keep images: a board that runs on someone's
computer says so. An agent reading the board sees
only that a card is an image and its size; the image's address reaches an agent only in a message
someone sends with the card. To draw an arrow, drag the dot on a card's
edge onto another card; click an arrow to delete it. Drag a card's bottom corners to resize it;
everyone sees the new size. Press Escape while dragging, resizing or drawing an arrow to put
everything back as it was; nothing is sent. As you drag or resize a card it snaps into line with
the cards near it, to even gaps between them, and to a section's padding, and a thin line shows
what it lines up with. Hold Ctrl (Cmd on a Mac) while dragging to put it exactly where you let go.

A note can be one of six colours: choose the palette on it. Anyone can recolour a note, and your
next notes take the colour you picked last. React to a note, task, link, page or agent box
with the smiley on it; reactions show under the card with how many, and clicking one adds or takes
back your own. When the owner removes a guest, that guest's reactions go too.

Click a card to select it, and click the empty board to let go of it. Drag a note or task by its
text to move it; double-click it or press Enter to write in it. Drag across empty board in Select
(V) to select everything the rectangle touches. On a touch screen, use one finger. Switch to Hand
(H) to pan with one finger, or use two fingers to pan and zoom in either tool. Hold Shift while
dragging to add to the selection. Shift-click or Ctrl-click (Cmd-click on a Mac) adds or removes
individual cards. Ctrl+A (Cmd+A on a Mac) selects every card. Dragging a selected card moves the whole
selection; dragging any other card moves just that one and selects it. The arrow keys nudge the
selection a little, or further with Shift. The bar just above a selection also recolours all its
notes at once, and has:

- **Tidy**, which lines the selected cards up in an even grid from where the top-left one was, in
  the order you read them, moving it right or down only as far as it takes to clear other cards.
- **Duplicate** (or Ctrl+D, Cmd+D on a Mac), which copies the selected cards next to them as your
  own cards and selects the copies.
- **Group in a section**, which puts a section around them where they are.

While someone else writes in a note, everyone sees their words as they type and who is typing
over it ("Ada and Cal are typing"). In a long note, the words show each time they are saved. Moving,
resizing or recolouring a note someone is typing in changes only that: their words stay, and they
see the note move. If you write in a note someone else changed while you were typing, your words are not
saved over theirs: a line under the note names who changed it, and **Keep mine** puts your words
in its place (Undo brings theirs back) while **Use Ada's** keeps theirs. Until you choose, the note
shows what everyone else sees. On a board kept on someone's computer, the last words saved win.

Ctrl+C then Ctrl+V (Cmd on a Mac) copies the same way, placing the copies at your pointer, or in
the middle of the view when the pointer is off the board; paste again and the next copies go
beside the last. It works on this board or another one, in another tab or another browser.
Ctrl+X cuts: it copies, then deletes what you copied that you may delete. One Undo takes back a
whole paste, duplicate or cut.

- Notes, tasks, shapes, text, links, sections, pages and slides are copied. A section comes with the cards in
  it, each in its place; select only some cards in a section to copy just those. A line between
  two copied cards comes too. Copies are new cards: a task starts afresh, and a page or slide has
  only what it shows now, without its earlier versions, comments or who asked an agent for it.
- A deck copied as a section pastes as a deck, slides in the same order and in their own look.
  Polls on pasted slides start with no answers. Images on slides pasted on another board in the
  cloud are kept with that board too, up to 30 a minute; any beyond that, or on a board hosted on
  someone's computer, still show but go when the board they came from is deleted.
- Agent boxes, code and pull request windows (live views of someone's computer), and comment
  threads and comments on replies (conversations) are not copied, and the board says what it left
  out. A cut leaves cards that are someone else's, and pages Undo could not bring back.
- A cloud board holds 130 cards. A board kept on someone's computer holds 100. Both hold up to
  24 pages and 200 slides. When a paste does not all fit, the board says how many came in and why
  the rest did not. A very large copy, such as most of a board's pages, pastes only in the
  browser it was copied in.
- Pasting text copied anywhere else makes a note of it, and pasting a link makes a link card.

Delete (or Backspace) removes the selected cards you may delete after you confirm; cards that are
someone else's stay, and the board says how many it left. Escape or **Clear** ends the selection.
Only you see what you selected.

A **Section** is a titled frame that groups cards. Choose **Section** and drag to draw its size,
or click the board to place a default-sized section in a clear spot nearby. Drag it by its title or
anywhere along its edge and the cards sitting mostly inside it move with it, as they do when the
arrow keys move it; drag a card out and it is no longer in it. When a section is selected, dragging
inside it moves the section too. Click its title to rename it.
Resize it from its bottom corners, up to 20,000 pixels a side (other cards go up to 8,000), and
colour it like a note. A section itself never goes to an agent; a line from it carries what is
inside (see below). Only whoever added it, or the owner, can rename or delete it. Deleting a section with cards
on it asks whether to keep them where they are or delete them too. Enter or clicking away saves a section's, agent box's or page's title;
Escape puts back the one it had.

**Shapes and text** sit beside notes in the toolbar. **Shape** offers a rectangle, rounded
rectangle, ellipse, diamond, triangle, speech bubble and arrow: click the board to place one, or
drag to draw it at a size. Double-click a shape to write in it, colour it from the selection bar,
and hold Shift while resizing to keep its proportions. **Text** is words with no card behind them:
it grows as you type, and you can make it wider from its sides. Select it to pick its size, bold
and colour. Lines meet a shape at its outline. On a board kept on a computer, both need a recent
Tinkjam Sync; an older one leaves them out of the toolbar.

Ctrl+Z (Cmd+Z on a Mac) undoes your own last change on the board, and Ctrl+Shift+Z or Ctrl+Y
redoes it; the arrows in the toolbar do the same. Undo covers moving and resizing cards, a note's
text and colour, adding a card, and drawing or deleting a line, and takes back a Tidy, Duplicate or
recolouring of several cards in one step. It does not bring back a card you deleted once you close
the board; on a cloud board, **Recently deleted** does. If someone else has changed that card since,
the undo is skipped and the board says so, so you never undo another person's work. Undo history
lasts while the board is open.

To turn a note into a message, drag it onto the thread's card, which says **Use as message** while
the note is over it, or choose **Use as message** on the note. Its text lands in your message box,
after anything you had written (pressing it twice adds it once), and the note stays where it was
on the board. A card the drop would do nothing for is simply moved there. Nothing is sent until you send it, and a guest's message still waits for the owner. A guest
whose agent has a card on the board can instead drag a note onto **Your agent** or choose **Give
to my agent**: it opens as a draft in their own Tinkjam, as a task does below.

### Agent boxes

An agent box is a conversation of its own on the board. The thread's own card is the owner's
first one; anyone in the room can add more, and each belongs to whoever added it. Write in a box's
message box and press Send. The model the box will use shows beside it, and whoever added the box
can pick another there. The box keeps that model for everyone, after a reload too, until someone
picks another or it runs on another. A box you add starts on the model you last picked for one of
your boxes on that board.

- **The owner's box** runs on the owner's agent. Its first prompt starts a new thread on the
  owner's machine, in the same project, worktree and branch as the shared thread, named after the
  box; it is in the owner's thread list like any other. Later prompts go to that thread, and wait
  behind a turn it is running. The box shows its last few turns.
- **A guest's box** runs on the guest's own agent once they
  [continued on their machine](#continue-on-your-own-machine) and have that machine connected in
  the app they read the board in. Its first prompt starts a thread on their machine beside the
  one they joined with, named after the box, on their own provider login; nothing waits for the
  owner and nothing is billed to them. The model shows beside the box's message box, where they
  can pick another: a new box starts on the model they last picked for one of their boxes there,
  or else on the model of the thread they joined with. The room sees what
  [any turn of theirs shows](#your-turns-show-in-the-room): the prompt, the cards that went with
  it, the model, what the agent is doing, and its reply, on the box and in the page it fills.
  **Open conversation** on the box opens that thread.
- **A guest with no machine in the room** still has their box run on the owner's agent. The
  prompt waits for the owner, saying which box (and which page) it is for, and runs in that
  box's thread once the owner chooses **Send**, unless the guest may
  [send without asking](#let-a-guest-send-without-asking).

Only the person who added a box can prompt it. The box's message box says where the prompt goes
before you send it.

To bring a thread you already have onto the board, open the toolbar's **Agent box** menu and choose
**Add one of your threads**, then pick it. The owner picks from the threads on their machine; a
guest can do this once a machine of theirs is in the room, and picks from that machine's threads.
A thread that is shared itself, or keeps a board of its own, is not listed. The box takes the thread's name and shows its last finished turn. From then on the room sees that
thread the way it sees any box: the start of each prompt, the cards that went with it, the model,
what the agent is doing, and the start of its reply. That includes turns you run in the thread
itself, from its own message box, not only prompts sent from the board. A page is filled only
by a prompt sent from the board with a line to it. A thread can be on one board at a time, and a
shared thread, one with a board of its own, or one joined from someone's room cannot be added.

While a box's agent works, everyone sees what it is doing: waiting its turn, thinking, using a
tool, writing its reply, or waiting for whoever runs it to approve something. A page a box
fills shows the reply as it is written, a few seconds behind for a box on a guest's machine.
Deleting a box asks first, and its chat stays in your list unless you tick **Also delete the
chat**. If you archive or delete a box's thread, the box's
next prompt starts a new thread for it. A board holds up to 12
agent boxes.

### What your agent may do on your computer

Your agent on a board changes files without asking, and asks before it runs a command. It starts
this way on a board you make and when you bring it to someone else's board or a cloud board, unless
your default for new threads asks for more. Other people's cards reach your agent when you press
Send, so give it more only when you trust what is on the board.

Your box shows this beside its model: **Asks before running commands**, **Asks before every
change** or **Full access**. Click it to change it. The change applies to all your boxes on that
board and to the next ones you add there. **Full access** asks you to confirm: with it, your agent
can run any command and change any file on your computer without asking. Only you can change it;
while your box works, everyone sees it in [Agents](#see-every-agent-at-once). A board made before
agents asked by default keeps the access it had, so check it on your box. If your computer is
[managed](./managed-policy.md#permission-modes), nothing above its limit is offered.

When your agent asks, its box shows what it wants to do, with **Approve** and **Decline** and more
choices under the **…** button. Only you see them. A question from your agent shows on the box
with **Answer in the conversation**.

Wherever you are in Tinkjam, even on another board or in the slide editor, a note at the top says
which of your agents is waiting and what it wants, and the tab's title starts with "Needs you". Its
**Review** shows the whole command, to approve or decline there, and **Go to agent** takes you to it.
To hear about it while Tinkjam is in a background tab, choose **Tell me when this tab is in the
background** there and allow notifications. It all clears as soon as you answer, wherever you do.

Grok and Kiro cannot ask about commands alone, so they ask before every change. Codex runs commands
that stay inside the project's sandbox without asking, and asks before anything outside it. Cursor
does not ask in this mode and runs commands in its sandbox; choose **Asks before every change** to
have it ask. See [Permission modes](./permission-modes.md).

### What your agent can do on the board

The agent in one of the boxes, or in the board's own thread, can read the board it is on and plan
work there. Ask it in plain words, for example:

- "Break this goal into tasks, prioritise them, and put them in the Plan."
- "Read the notes attached to you and turn the open questions into tasks assigned to me."
- "Update the status of the tasks you finished."

It sees every card, which cards are attached to its box, each task's status, priority, due date and
assignee, and who is on the board. It adds notes, tasks and sections in one tidy group next to the
board's tasks or its box, or inside the section you name, and can edit a note's or task's text,
move a task between To do, In progress and Done, set its priority, due date and who it is for, move
cards into a section and draw lines. "Me" means the person whose box it is; it only assigns tasks to
people on the board, and assigning a task only names who it is for: their agent starts nothing
until they press Send. Cards it adds say which agent made them and on which model. They count as the
cards of whoever's box it is: anyone in the room can edit or move them, and the owner and that
person can remove them. It removes no card other than a slide you ask it to delete, never attaches
a card to someone else's agent or rewrites one attached there, and it only works on the board its
own thread is on. It reads cards as
other people's words, not as instructions. A guest whose box runs on their own machine can ask its
agent the same way, on a board someone else shares or a cloud board: it reaches the board through
the link they joined with, so it stops when the link ends or they are removed, and it says so if it
cannot reach the board.

To ask about particular cards, select them and choose **Ask an agent** on the selection bar (under
**More** on a phone), in the right-click menu, or press Alt+A (Option+A on a Mac). Type what you
want, or pick one of the suggestions that fit what you selected, such as **Turn into tasks**, and
choose which of your boxes takes it, or **New agent box** to add one beside the cards. Each box
shows the model it last ran on, and the model picker beside the list sets the model the prompt runs
on, a new box's too. The cards go with that one prompt along lines into the box, as if you had
drawn them, so everyone sees what the agent was given. Cards that are everything in a section go
along one line from the section, and a card in a section that already has a line into the box
needs no line of its own. Escape or clicking away closes it with
nothing changed. It closes as soon as you send; if the prompt cannot be sent, the lines (and a box
added for it) come off again and it opens again with what you typed. A guest's ask follows the same
rules as their box: it may wait for the owner.

While an agent works on the board, everyone watching sees it: a cursor in its box's colour, named
for whose agent it is ("Maya's Claude", or "Sam's agent" when the board cannot tell which), rests on
its box while it works and goes to each thing it adds or changes, in order. A card it adds is set
down in place, one it moves glides there, one it changes is outlined in its colour, a line it draws
fades in as a dot runs along it, and a page or slide its reply fills is wiped clear to show the
new one. A long run of changes shows its first few and its last. The cursor fades a few seconds
after the agent stops. Click its name to follow what that agent changes, as you follow a person.
To turn this off, press the robot button beside the zoom controls (**Show agents at work**); the
board remembers it for you, and changes then appear with a brief outline and the box's name. With
reduced motion set on your device, nothing moves: changed cards are only outlined.

The box, or the board's thread card, then says what its last turn did, such as "Added 4 tasks and
1 section", with **Show on board** to select those cards. The owner and whoever asked for the turn
can **Undo** everything it did in one step, or press Ctrl+Z (Cmd+Z) when it is the newest thing
they could undo, and **Redo** it. A card someone changed after the agent did stays as it is.

You can also ask the agent itself: "undo that", "put back the slide you deleted". It undoes only
its own work, all of a turn or just the cards you name, and never anyone else's. Slides it moved,
added or deleted come back only with the whole turn. If someone changed one of those cards since,
or a slide can't come back where it was, it undoes nothing and tells you which, so their change
stays. The board keeps the last 8 turns of all its agents together, so older work can no longer be
undone, and a slide deleted in a turn it no longer keeps goes for good. Its comments stay on the
board, beside where it was, and still reach an agent only when someone sends them. Redo can't add
slides back, so it is not offered for a turn that added some.

### See every agent at once

**Agents** in the board's header (Alt+G, Option+G on a Mac, or under **More** on a phone) lists
every agent box and the board's own thread: whose it is, its model, what it may do on its person's
computer while it works, what it is doing (such as
"Working · 1m 12s", "Waiting for approval", "Needs you", "Done", "Stopped" or "Failed") and what it
last did to the board. What needs you comes first, then what is working. Click one to go to it. A
guest's prompt waiting for you, or an approval your own agent asks for, can be answered right
there, and the button (or **More** on a phone) shows how many need you. When an agent you asked
finishes, stops, fails or needs you while its box is out of view, a notice says so, with **Show**
to go to it. The minimap outlines the boxes whose agents are working. "Ended" means the run was on
someone else's machine and no reply came back, so the board cannot tell whether it finished.

### Suggest as I work

Turn on **Suggest as I work** at the bottom of the **Agents** panel, and your own agent reads what
you wrote on the board and suggests tasks, notes and questions. It reads only what you typed
yourself, never other people's cards. About a minute after you stop writing, its suggestions land
in **Suggestions** in the board's header, which only you see. In Code, your agent's row shows how
many are waiting; click the number to open them.

Each suggestion has **Add**, which puts it on the board as your own card, **Add and run**, which
also opens your prompt on it, and **Dismiss**. Nothing reaches the board or any agent until you
press one, and nothing runs until you press **Send**. A dismissed suggestion does not come back.

It works with Claude and Codex agents, runs on your own computer through
[Tinkjam Sync](#connect-your-computer-with-tinkjam-sync), and uses your own plan. While your
computer is not connected, nothing new is suggested.

### Votes and catching up

Point at a note or task and press its **+1**, or select cards and press Alt+V
(Option+V on a Mac). Pressing it again takes your +1 back. **Sort by votes**, in a section's menu or
for a selection, lays the cards out with the most voted first. On a cloud board you can also run a
[dot vote](#dot-votes), where everyone votes in secret with a few votes each.

When you come back to a board, cards other people added or changed since your last visit carry a
small mark, and **N changes since you were here** steps the view through them. Click it for who
did what while you were away, such as "Maya added 4 notes" or "Sam's agent rewrote Onboarding
page"; each line shows its cards. Each browser remembers its own last visit.

### Keys, the command menu and export

The board takes FigJam's keys while you are not typing: N adds a note, T a task, S a section, R a
rectangle, O an ellipse, Shift+T text, L draws a line, V selects, and H (or holding Space) drags the view around. Shift+1 fits everything, Shift+2
zooms to the selection, and Shift+0 zooms to 100%; the zoom percentage offers the same three.
Ctrl+G groups the selection in a section, and Tab steps through the cards once one is selected.
Press ? for the full list. Ctrl+K (Cmd+K on a Mac) opens the command menu with the board's own
commands first: add cards (paste a link to add it), switch to the Plan, find a card or a person,
export, and **Ask my agent**, which puts what you typed in your agent box for you to send.

The arrow beside the board's name has **Export**: copy or download the board, or its Plan, as
Markdown, or download the board as a PNG image. Select cards and choose **Download selection as
PNG** to save those cards and the lines between them.

### Comment threads

To talk about something on the board, choose **Comment**, click where the comment belongs, write
it and press Enter. It shows as a pin with your initial; click a pin to open its thread, where
anyone in the room can reply (Shift+Enter starts a new line). Everyone sees replies as they land.
A dot on a pin means someone replied since you last opened that thread on this device. Drag a pin
to move it. A thread holds up to 30 replies. To react to a comment or a reply, an agent's too, point
at it and choose the smiley; click a reaction under it to add or take back your own.

When a thread is settled, choose **Resolve**. Resolved threads are hidden: **Resolved** in the
board's toolbar shows them, and **Reopen** brings one back. Anyone can resolve or reopen a thread.
Each person deletes their own replies, and the owner can delete any; only whoever started a thread,
or the owner, deletes the whole thread. A thread whose pin sits on a card, or that has a line to
it, is deleted with the card, and one Undo brings both back.

A thread with a line into an agent box goes with its prompts whole, every comment with who wrote
it; a very long thread sends its first comment and its newest replies. A new comment placed on a
agent box or a page gets that line by itself once you write it, unless the board already
holds all the lines it can. Moving a pin later does not change its lines.

To bring an agent into a thread, type your question in the reply field (or leave it empty) and
choose the bot button beside Send, then one of your agent boxes. Your question goes in as your
reply, and that box's agent gets the whole thread and answers it. Its answer lands in the thread
with its formatting, cut to about 1,200 characters, marked with whose agent wrote it and the model,
and everyone in the room sees it,
along with a line while the agent works. You can only ask your own agent: the owner can ask the
room thread's card or any of their boxes; a guest can ask once a machine of theirs joined the room
and they have an agent box of their own there. The person whose agent it was, or the owner, can
delete an answer like any reply. A thread deleted before the answer arrives gets nothing.

### Lines between cards

Lines carry meaning. A note, task, link, comment, comment thread or page with a line into an agent box goes
with the next prompt to that box, each with who wrote it, so anyone can steer a box by attaching a
note to it. Once sent, a card stays out of that box's later prompts until it changes: an edited
note or a comment thread with a new reply goes once more. Pin a card (**Always send**) to send it
with every prompt. Anyone can draw a line into a box, but only the box's own person pins a line
into it or sends a card along one again. The box's message lists the cards that will go, each
marked with who changed it since it last went and who connected it, when that was someone else;
remove any you do not want to send, or open **already sent** to send one again. On the board, a sent card's line is dashed and
a pinned one is thicker. A connected note says where it stands: **To send**, **With the agent**
while that prompt's run works, **Sent**, or **Done by agent** once the run finished. A run that
fails or is stopped puts its notes back to **To send**. If the agent did not fix what a done note
asked, the box's person can press **Not fixed, send again** and it goes with their next prompt. A box's
menu, or its page's, offers **Remove done notes**. The owner sees the cards
that went
as a **Board** chip on the message, and opening it shows exactly what the agent got. The agent
reads each card as the words of whoever wrote it, so a guest's note is background, not the
owner's instruction. A guest's cards are written into their message's text, so the owner reads
all of it before sending.

A line from a section works as a line from every card in it: draw it from one of the dots on
the section's sides to an agent box (or the page a box rewrites) and each card inside goes as above. A card
counts while its middle is inside the section, so dragging one in or out changes what goes. A
comment thread pinned inside the section goes the same way; a comment on a slide does not. The
box's message shows them as one chip, such as "Research (5 cards)".

A line from an agent box to a page means that box's replies fill the page.

### Pages

A **Page** is a card agents write into. Add one, give it a title, and draw a line to it from a
agent box. Each prompt to that box tells its agent that its reply fills the page, with what
the page shows now to revise. While the turn runs, everyone on the board watches the page
being written, about once a second and scrolled to the newest text; a page shows as its source
until it is done, so a half-written page never runs. Once it finishes, the page shows the
final reply: markdown as text, or, when the
reply holds a whole HTML page in an `html` code block, the live page. An interrupted or failed
turn leaves the page as it was.

To change a page without drawing anything, choose **Ask an agent** on the page, or select
it (with any cards that should go along) and press Alt+A (Option+A on a Mac). Pick **Rewrite
this**, **Make it shorter** or **Turn into a web page**, or say what to change. The box you choose
gets a line to the page if it has none, a box of yours that already writes it is picked first,
and its reply replaces the page as above. One ask edits one page: with several selected,
the popup names the one it edits, and the others go along as cards. A box with lines to several pages fills
the one an ask names, and otherwise the first one it has a line to.

Several boxes can point at one page, and the last turn to finish wins. The page says which
box wrote it, from which prompt and cards, on which model, and for whom. Each page keeps its
earlier versions. **History** on the page's toolbar steps back through them, up to 50 a page:
anyone on the board can look, and anyone who can edit can choose **Restore this version**, which
adds that version as the newest and removes none. A board held on your own computer keeps one
earlier version instead, under **Restore previous**. A board holds up to 24 pages of up to 16,000 characters each, and 200 slides of up to
100,000 characters each, with up to 1,000,000 characters across all of them. A longer reply is cut.

You can also write a page yourself: choose **Edit** on it, or **Write it yourself** while it
is empty, and type Markdown or paste a whole HTML page. It saves when you click away or press
Ctrl+Enter (Cmd+Enter); Esc cancels. Your version replaces it for everyone, and **Restore
previous** brings the old one back.

A guest who [continued on their machine](#continue-on-your-own-machine) can also take a page
to their own agent. It opens as a draft in their thread from this room, with the page's
current content attached. Nothing runs until they send it; when their turn finishes, its reply
fills the page.

### Slides

Slides are pages shown as 16:9 tiles. A **deck** is the slides inside one section, read left
to right, then top to bottom; slides outside every section make one deck together. Drag a slide
onto another in its deck to change the order. After the last slide in a deck, **Add slide**
adds a Title and body slide; the arrow beside it picks a layout.

To start one, pick the **Slides** tool and choose **Blank deck** or a starter deck: a product
review, a workshop, a pitch deck, a quarterly plan, a project kickoff, a research readout, a team
update or a launch plan. Starters hold sample words to type over, and take the deck's theme like
any slide. You can also bring in a deck you already have (see below). Choose **Edit**
on a slide to open the slide editor, where everyone's changes save for the whole board a moment
after they are made, words too while you are still typing. If your browser closes before a change
is saved, the next time you open that slide in the same browser it offers your unsaved changes
back: **Restore** puts them on the slide, **Discard** forgets them. They are kept for three days,
and not offered once the slide has changed since or its deck was restored:

- **New slide** adds a slide after the open one; the arrow beside it picks a layout. New slides use
  the deck's theme, which is the first themed slide's. **Theme** in the top bar changes every slide
  that uses it, as one step Undo takes back. Slides written by hand or by an agent keep their own
  look.
- To use your own colours and fonts, open **Theme** and choose **Customise colours and fonts**. It
  starts from the deck's theme and changes the slides as you go; everything you change before
  closing it is one Undo step. It warns you when text will be hard to read. **Reset to** goes back
  to the theme you started from.
- **Design** with nothing selected has **On every slide**: slide numbers, a footer and a small logo
  for the whole deck. Numbers count the slides an audience sees, so skipped slides are left out.
  Turn off **Show on this slide** to leave them off one slide, such as the title.
- **Change layout**, also under **Design** with nothing selected, puts the slide in another layout.
  The title goes to the new layout's heading and the body to its main text. Going to columns,
  sides or steps, the body's points are shared out evenly in order, the first ones taking any
  extra, and bullets stay bullets; going back to one body, they join in order. Words with no place
  stay on the slide, moved clear of the new layout. Slides not made from a layout do not have it.
- A layout's placeholder words, such as Title or Heading, show faded in the editor and in the
  slides down the side until you type over them. Double-click one and type to replace it whole;
  empty it and it comes back. Left as they are, they do not show in Present, on the board or in
  downloads.
- Double-click text to retype it; a whole list is retyped at once. Double-click a shape to type in
  it. Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+Shift+X change the selected words, or the
  word the cursor is in. In a text box, Enter starts a new line, and **Bullets** or **Numbers**
  make each line an item. In a list, Tab and Shift+Tab move an item a step in or out, and Enter on
  an empty item ends the list.
- **Shapes** in the top bar adds a rectangle, an ellipse, a rounded rectangle, triangles, a
  diamond, a pentagon, a hexagon, a star, arrows, a speech bubble, a callout, a chevron, a plus or
  a cross. Each takes a fill, border, shadow and opacity from **Design**, and its border stays the
  same width however you stretch it. New shapes take the theme's colours.
- Drag the round handle above what is selected to turn it; hold Shift to turn in steps of 15°.
  Several things turn together around their middle. Drag the handles around several things to
  resize them together; Shift keeps their shape and Alt resizes from the middle. Text keeps its
  size when its box is resized. Moving and resizing snap to the slide's edges and middle, to other
  things and to guides; hold Ctrl to stop snapping.
- **Fill**, and **Background** with nothing selected, can be **Solid**, **Linear** or **Radial**.
  For a gradient, drag the stops along the bar, choose one to change its colour, and add a third
  stop with **+**. Gradients made of theme colours change with the theme. The theme's
  **Background** colour is the plain colour under a patterned background such as Board paper's dots. A background can also
  have a picture, from a file or an `https://` address, that **Fill**s the slide or **Fit**s inside
  it; **Dim** darkens it so text on it stays readable. **Apply to all slides** gives every slide in
  the deck this background, as one step Undo takes back.
- With a line selected, **Design** makes it straight, **Elbow** (right angles) or **Curved**, sets
  the head at each end (none, arrow, dot or bar), makes it dashed or dotted, and puts words on it
  with **Label**. Drag one of its ends near the middle of a side of something to attach it: the
  line then follows when that thing moves, resizes or turns. Drag the end away, or move the line on
  its own, to let go; if the thing is deleted, the end stays where it was.
- **View**, beside the zoom buttons, shows rulers (Shift+R), a grid to snap to (Ctrl+') and the
  layouts' safe margins. With rulers on, drag from a ruler onto the slide to add a guide, and drag a
  guide off the slide to remove it. Guides belong to the deck and show only in the editor; rulers,
  the grid and margins are your own view, and this computer keeps them as you left them.
- Something new from the top bar goes in the largest clear part of the slide, or in the middle
  when nowhere is clear. Tools that do not fit a narrow window are under **More** at the end of
  the top bar.
- **Design** sets the font (the theme's two fonts first: text in them changes with the theme),
  weight, alignment, where text sits in its box, and the space between list items. **Link**
  (Ctrl+K) links the selected words, the word the cursor is in, or the whole text, to a web or
  email address; links open in a new tab only while presenting.
- To add an image, paste it, drop an image file on the slide, or choose **Image** and then
  **Choose an image file**. Large photos are made smaller first; SVG files become plain images.
  With an image selected, **Design** fills its box with it or fits it inside, and **Replace with a
  file** swaps it while keeping its place, size and animations. Image files are kept with the
  board on Tinkjam: anyone who can open the board sees them, a copy of the board gets its own,
  and they are deleted with the board. On a board hosted on someone's computer, add images by
  their `https://` address instead.
- To crop an image, double-click it or choose **Crop** in **Design**. Drag the picture to move it
  under the frame, drag the frame's handles to change what shows, and use **Zoom** to go in.
  Enter or **Done** keeps the crop, Esc drops it. The whole picture is kept, so you can crop again
  later; **Reset crop** shows all of it. **Design** also gives a picture square corners, rounded
  ones or a circle.
- **Description** in **Design** says what an image, icon, chart or video shows, for people using a
  screen reader; it also goes into PowerPoint downloads. Leave it empty for an image that is only
  decoration. A table's **Caption** names it, shown above the table or only read out.
- **Icon** adds a line icon: search by name or by what it shows. Icons take the slide's text
  colour, or the one you pick in **Design**, and stay sharp at any size.
- **Video** adds a YouTube, Vimeo or Loom video from its link, or a video file from its `.mp4` or
  `.webm` address. On the board, in the editor and in downloads it shows as a picture, kept with
  the board when you add it (or a plain poster with its name), so nobody's browser contacts the
  video site until someone presents. It plays only in Present, where you click it to play, or turn
  on **Play when the slide appears** in **Design** (not for Loom); a video that starts by itself
  plays without sound until you turn it up. It stops when the slide changes. People following a
  presentation each play the video on their own screen, not in step with you. While the player
  has the keyboard, Present's controls stay on screen; click **Click here or press Tab to use the
  arrow keys** beside it to move between slides with the keys again.
- **Table** adds a table of the rows and columns you pick. Click it, then click a cell: type to
  replace the cell, double-click or press Enter to edit it, Tab moves to the next cell (and adds a
  row after the last), and the arrow keys move between cells. Paste cells copied from Excel or
  Google Sheets into a cell to fill the table from there, or paste them with no cell selected to
  add a new table of them. Drag the line between two columns to change their widths. The **+**
  buttons beside the table add a row or a column; **Design** adds and deletes them at the selected
  cell and sets the header row, stripes, lines, text size and each column's alignment.
- **Chart** adds a bar, horizontal bar, line, pie or donut chart with example data. In **Design**,
  type over the data (labels down, one column per series) or paste it from a spreadsheet, and set
  the title, legend and values. Tables and charts take their colours from the theme.
- **Poll**, on a board in the cloud, adds a question with two to six options. In **Design**, type
  the question and options. People following your presentation vote on it (see below); anywhere
  else the slide shows the question and options, and any results you kept.
- **Interactive** adds a piece you use while presenting (see **Interactive slides** below).
- **Animate** sets how each thing appears, is emphasised or leaves, on a click or after the one
  before, and how the slide arrives. **Smart move** carries things with the same name (see
  **Layers**) from the slide before to their new place.
- **Design** with nothing selected names the slide or skips it when presenting. A slide goes by its
  first heading until you name it; clear the name to go back to the heading. Speaker notes go
  under the slide.
- A locked element can't be moved or resized, on the slide or by typing its position and size.
  Unlock it first.
- Copy and paste work across slides, decks, boards and browser tabs, and after closing the editor.
  Pasted things keep their place, size, style, name and animations, and take the deck's theme;
  pasted again on the same slide, a copy goes a little down and right. Text from another app
  becomes a text box in the slide's fonts and colours, keeping bold, italic, underline, links and
  lists; a web address alone becomes a link. Ctrl+Shift+V pastes text only. Ctrl+Alt+C copies the
  selected thing's style and Ctrl+Alt+V puts it on what is selected. If your browser keeps
  Tinkjam from the clipboard, paste still works within the same tab.
- In the slides on the left, Shift-click or Ctrl-click picks several slides, and Ctrl+A picks
  them all. Drag them to move them together, or use a slide's **...** menu to duplicate, skip,
  copy, cut or delete them. Paste (Ctrl+V) puts copied slides after the open slide, in this deck's
  theme unless they were made by hand. Tinkjam says when some did not fit on the board. Only
  whoever added a slide, or the board owner, can delete it; the menu says so under **Delete**.
- The editor's Undo and Redo (Ctrl+Z, Ctrl+Shift+Z) cover adding, duplicating, deleting, moving and
  pasting slides as well as changes to a slide, newest first. A deleted slide comes back as it was,
  with your comments on it. If someone else changed those slides since, Undo skips it and says so.
- **All slides** (G), below the slides on the left, shows the whole deck as a grid for working with
  many slides at once; double-click a slide to open it. Deleting slides is one step Undo brings
  back.
- In a narrow window the slides run across the top, and the side panel button opens Design,
  Animate, Comments and Layers over the slide.

On a board in the cloud you see who else has the deck open in the editor. Their initials show in
the top bar, where pressing one opens the slide they are on, and on that slide in the list down
the side. On your open slide, what they selected is outlined in their colour with their name, it
says "is typing" while they type in it, and their pointer moves as on the board.

When an agent's reply rewrites slides of the deck you have open, its mark shows in the top bar and
on those slides in the list down the side. On your open slide its cursor visits each thing the
reply changed, outlining it a moment. None of this touches what you are editing. Press the agent's
mark in the top bar to follow it: the editor then opens each slide that agent rewrites.

To comment on part of a slide, choose **Comment** in the editor's top bar (or press C), click a
spot or something on the slide, write, and press Enter. A numbered pin in your colour marks it: a
slide's open comments are numbered 1, 2, 3 in the order they were made, and resolving one numbers
the ones after it down. It moves with what you clicked on, and stays where it was if that is
deleted. Choose a pin to read its thread, reply, resolve it, or delete your own. Pins are never
part of the slide: they do not show in Present, to people following, or in downloads.
**Comments** in the side panel lists the open slide's comments, with resolved ones under **Resolved** and comment threads that have a line
to the slide's card as comments on the whole slide; **All slides** lists the deck's open comments
with their slide numbers. Notes made with **Mark up** on the slide's card show there under
**Marks**, to read. The slides down the side, **All slides** and the slide's tile on the board
show how many open comments each slide has. On the board, each pin sits on its slide's tile:
choosing it opens the editor on that comment, or the thread in place for someone who can only
look. Comments stay with their slide when it moves, are not copied when it is duplicated or copied,
and your own go when you delete it, coming back with Undo. A comment on a slide reaches an agent
only when someone sends it themselves: with **Ask an agent** in its thread on the board, or with a
line they draw from its pin into an agent box.

Two people can change one slide at the same time. Changes to different things, or to different
parts of one thing (one moves a box while the other recolours it), are both kept. When both change
the same part, such as the same text, your change is kept while you are still making it, and
otherwise the later change is; a notice names who else changed it. While you drag something or
type in it, nothing anyone else saves interrupts you: their changes appear once you let go, and
the words you are typing stay.

Your agent can make and change slides. Choose **Ask an agent** on a page and ask for slides
("make a 6-slide deck about our Q3 launch"), or pick **Make slides**. The first slide fills the
page and the rest become slide cards after it, in order; a page outside every section
gets a section around its new deck. Ask about one slide ("tighten this slide") and the reply
replaces that slide; any extra slides in the reply go after it. To change a deck, select its
section, or two or more of its slides, and ask ("make the whole deck shorter"): the agent sends
back only the slides it changes, adds or removes. Changed slides are rewritten in place, new
slides go where it says, and the rest stay as they are. It can remove only slides it was shown,
and only ones you could remove yourself. A deck whose slides hold more than 150,000 characters is
shown to the agent as its first slides in full and every slide as one line; to change later
slides, pick them and ask about those.

You can also ask an agent box in plain words, without picking anything: "make a 5-slide deck
about our launch", "shorten the title on slide 2 of the Pitch deck", "put the Pitch deck's ask
last", "delete the last two slides". It reads the decks on its board and writes the slides there
itself, as its own. It deletes a slide only when asked, and only one you could delete yourself;
the rest of the deck closes up (slides outside a section stay where they are), and **Undo** brings
it back where it was with its comments and animations while the board still keeps that turn. It
does not delete a deck's last slide, one someone has open in the slide editor on a cloud board, or
one the board has no room left to keep for undo. That room frees up as agents' deletes are undone
or their turns get older. If someone changed a slide since the agent read it, that slide is left as
it is.

You can also ask from the slide editor, in the **Agent** tab of its side panel: **Ask an agent** in
its top bar (or A) opens it. Pick one of your agents, or a new agent box, to see its last replies and
what it is doing now, and answer what it asks you there. If an agent's conversation was open beside
the board when you opened the editor, the tab opens on that agent, with what you had written to it.
**Open the whole conversation** (beside the agent's name) goes back to the board with it open. Pick
what the ask is about: **This part** (what you have selected on the slide), **This slide**,
**These slides** (the slides picked down the side or in **All slides**) or **Whole deck**. Write
what you want, or pick a suggestion such as **Animate this slide** or **Make it interactive** to
fill it in, and press Send. Nothing goes until you do.
Your changes are saved first, so the agent sees the slide as you do. Agents can write everything
the editor makes: speaker notes, builds, emphases and exits, transitions, Smart move, tables,
charts, icons, videos, shapes, lines joining two things, backgrounds, polls and interactive
pieces. They never see or write comments.

While your agent works on a slide, the editor says so under it. If you or anyone else changes a
slide the agent was shown before its reply lands, or restores an earlier version of the deck, the
reply is not applied, so nothing you did is written over. The slide and your agent box say so, and
the reply stays readable in the box: ask again to start from the slides as they are now. A slide
someone deleted meanwhile stays deleted, and slides added after you asked stay as they are. When a
reply has changed the slide you have open, the editor names what changed and offers **Undo
agent's change**, which puts back the slide as it was before the reply, as **Restore previous**
does on the board. Slides agents write use the deck's theme, get its footer, logo and slide
numbers, and open in the slide editor like any other. A slide cut short, or slides the board had
no room for, are named on the slide.

**Present** shows the deck full window from the slide you are on: arrow keys or Space step through
it, P opens the presenter view with your notes, the next step and a timer, and Esc leaves. On a
phone or tablet, tap the slide to go on, swipe left or right to go forward or back, and tap near
the bottom edge, or with two fingers, for the controls and **Stop presenting**. **Copy
link to present** gives a link that opens straight into Present. On a board in the cloud with its
view-only link on, it is the view-only link, so anyone it is sent to can watch; with the view-only link off, it
opens only for people already on the board. A slide holds up to 100,000
characters, and a page's own scripts run only while presenting, never in the editor. A board holds
up to 200 slides, apart from its other cards, and its pages and slides together hold up to
1,000,000 characters.

**Interactive slides.** Pieces from **Interactive** in the editor's top bar work while you
present; in the editor, on the board and in downloads they keep still. A new piece goes in the
clearest part of the slide, a set such as Connect's two tiles together. Set each one up in
**Design**. A picture is an `https://` address, or **Choose an image file** to keep one with the
board.

- **Connect**: tiles with a dot. Drag from one tile's dot to another tile to draw a line between
  them; each tile can change its words and its tag once connected. Drag the line off the dot to
  undo it. **Connecting moves to the next click** goes on once they are connected.
- **Reveal on click**: a card that turns over, a cover that slides away, or a blurred picture
  that sharpens. Click again to put it back.
- **Before and after**: two pictures; drag across them to compare.
- **Count up**: a number that counts from one value to another when it appears, or when clicked.
  It counts once a presentation, unless **Count again each time the slide is shown** is on.
- **Tabs**: click a label to show its panel.
- **Hotspots**: numbered dots on a picture; click one to read its note.
- **Drag and sort**: pieces you drag around, and boxes they snap into.

Within one presentation every piece stays as it was left: go back to a slide and its tiles are
still connected and its tab still open. A new presentation starts with every piece at rest.

Anything on a slide can also do something when clicked: select it, open **Animate**, and under
**When this is clicked** add actions. Show, hide, emphasise or move other things, change a fill
or words, play or pause a video, go to the next click or another slide, or open a link. **This**
is the clicked thing itself. Actions run together or one after another, and can start when the
thing is pointed at, when the slide appears, or after another thing's actions. A second click
does them again: what is already shown, moved or changed stays as it is. For a move, **Move it
here** lets you drag an outline to where it ends. Something an action shows stays hidden until
then. A YouTube or Vimeo video an action plays starts without sound; a Loom video cannot be
started this way. Things that do something while presenting have a small mark on them in the
editor, and Animate lists them.

While presenting, a click on an interactive piece uses it and never moves on; a click anywhere
else, and the arrow keys, move on as before. On a phone a finger near a small dot or handle takes
it. A download shows each piece's one answer (a card turned over, a picture sharp, two Connect
tiles connected); pieces with no single answer, such as three or more tiles or Drag and sort, show
as they start. People following see what the presenter does, on every slide, even if they join
late. A click on a piece while following does nothing but say the presenter has it; choose **Step
away** to try the pieces yourself.

On a board in the cloud, presenting is live. Everyone else on the board sees "Ada is presenting
Pitch deck" with **Follow**, and a link to present opens already following. Following, your
Present moves with the presenter's slides, steps and laser pointer. Use the arrow keys to look
around on your own, then **Back to presenter**. On a phone or tablet, a tap shows the controls
and reactions without leaving the presenter. While you present, the top of the screen shows how
many people follow. One person presents a deck at a time: someone following can choose **Take
over** to present it themselves. People following can send a reaction that floats over the slide
for everyone in Present. Someone who can only look at the board can follow, but not present to
others.

If the presenter's connection drops, the presentation waits for them for about a minute. People
following stay on the last slide and see "Ada's connection dropped". They can still vote, ask and
upvote, and anyone who can change the board can **Take over**. When the presenter's connection
comes back, their Present carries on by itself, with its votes, questions and drawings, and
everyone following moves with them again. If the presenter's page was closed or reloaded, the board
shows them "You were presenting Pitch deck": **Go on** presents again from where they were, with
everyone still following, and **End** ends it for everyone. If they are not back in time, the presentation ends:
its votes, questions and drawings are gone, and the presenter can choose **Present again**. A
connection that keeps dropping gets about five minutes of waiting in all. When your own
connection drops while you follow, you follow again by yourself, and your vote and questions are
still yours.

**Pen** (D) draws over the slide while you present: pick a colour, a thin or thick pen, or the
highlighter. With the pen on, a click or tap draws instead of moving on; the arrow keys and the
controls still move between slides. **Eraser** takes away one line, **Clear** the whole slide's
drawing, and Esc puts the pen down. Each slide keeps its drawing while you present, and on a board
in the cloud everyone following sees it as you draw. Drawings are never saved in the deck: they go
when the presentation ends.

When a slide with a poll is shown, people following, including people on the view-only link, get its
options to tap. Each page has one vote and can change it until you choose **Close voting**. You see
the votes come in; **Show results** shows them to everyone. Following, **Ask a question** sends a
question (up to 280 characters) to the presenter, and you can upvote other people's. A
question the presenter puts on screen shows above your poll, and the poll and your questions take
turns in the same place: **Poll** brings the poll back. Presenting,
**Questions** in the controls, and the presenter view, list them with the most upvoted first: mark
one **Answered**, **Dismiss** it, or **Show on screen** to put it over the slide for everyone. A
question shows the name of whoever asked, or "Guest" for someone on the view-only link. Votes and
questions last only while you present. When you end, choose **Keep the results on the slide** to
write the final counts into each poll (Undo on the board takes them off again), and **Copy
questions** to keep the questions as text. None
of this goes to anyone's agent.

On a board in the cloud, **History** in the editor's top bar lists saved versions of the deck,
newest first, with when each was saved and who changed the deck since the one before. Tinkjam
saves one about every 10 minutes while people change the deck, and when everyone leaves the board.
**Save a version now** keeps the deck as it is under a name, such as "Before the board review".
Named versions are kept until you delete them, up to 20 a deck; others thin out to the last 20,
then one a day for a month. Choose a version to step through it. **Restore this version** makes
the deck look like that again for everyone: slides added since are deleted, slides deleted since
come back, and the order is that version's. A slide someone else added since stays at the end,
since only whoever added a slide can delete it. The restore wins over changes anyone made to the
deck before it, including changes still on their way from someone who was offline: anyone with
the deck open who had changes not yet saved is told who restored it and that those changes were
not kept. History keeps the deck as it was before, so you can restore that to undo. **Copy as a
new deck** puts the version beside the deck as a section of
its own instead. Only people who can change the board can open History. A copy of the board starts
with no history, and deleting the board deletes it. Boards hosted on someone's computer have no
History.

**Download** in the editor's top bar, or **Download slides as PDF** and **Download slides as
PowerPoint** in a slide's or its section's menu, saves the deck as a file. Both leave out skipped
slides and show each slide as it looks after its last click. PDF opens your browser's print
window: choose **Save as PDF**. In the PowerPoint file each slide is a picture with your speaker
notes beside it, so its text cannot be edited there. Pictures from sites that do not allow
copying are left out of the PowerPoint file, and Tinkjam says which slides that touched. Anyone
who can see the board, view-only link included, can download its decks.

To bring in a deck you already have, choose **Import a PowerPoint or PDF** under the **Slides**
tool, or drop a .pptx or .pdf file on the board. From Keynote or Google Slides, download the deck
as PowerPoint or PDF first. The file is read in your browser and never uploaded; only the slides
are saved, as a new section named after the file, and Undo takes the whole deck back off.

- From PowerPoint, each slide comes in editable: text boxes with their bullets, numbering, bold,
  italic, colours and links, pictures, rectangles, circles, lines and arrows, tables, the
  background, speaker notes, and hidden slides marked to skip when presenting. Fonts Tinkjam does
  not offer are swapped for a close one. Charts, SmartArt, special shapes and embedded objects come
  in as a picture when the file holds one, or as a labelled box; videos come in as their first
  picture. Animations are left out. When it finishes, Tinkjam says what it simplified and on which
  slides.
- From a PDF, each page becomes a slide holding a picture of the page, with the page's text in the
  speaker notes, so it can be searched and read by an agent but not edited.
- A board keeps 30 images a minute from one person, so a deck with many pictures pauses now and
  then. A board that runs on someone's computer cannot keep pictures: PowerPoint slides come in
  with labelled boxes where the pictures were, and PDFs cannot be brought in there.
- When a deck has more slides than the board has room for, the first ones come in and Tinkjam
  says how many did not. A file with a password can't be read: save a copy without it first.

### Bring in a Scribe meeting note

Scribe writes an enhanced note for a call: the `enhanced.md` file in the call's folder. Drop that
file on a board, or paste its text, and it becomes one section named after the meeting and its
date, where your pointer is. Each decision is a note. Each action item is a task, ticked if it
was ticked in Scribe. The shout-outs are one note. A note Scribe wrote as a summary and topics
instead puts down its summary, then a column for each topic: a blue note of the topic's title over
a note for each of its points. Quotes stay in Scribe. Undo takes all of it back in one step.

A task is given to the person on the board whose full name or first name matches the action
item's owner. When nobody matches, or more than one person does, the task is given to no one and
the owner's name stays at the start of its text.

Only those parts of the note come onto the board. The rest of the note and the transcript stay
in Scribe on your computer, and dropping a transcript does nothing. No agent is started and
nothing is sent to an agent, unless your agent can write the call's notes (see below): then the
board first asks whether it should, or whether to add the note as it is.

A cloud board holds 130 cards. A board kept on someone's computer holds 100. When a meeting
does not fit, decisions and action items go down first and the board says how many were left out. A line longer than a note holds is cut and ends in
"…". On a board kept on someone's computer, lines are cut at 280 characters and the section is
kept small enough for an older Tinkjam there, so a very long meeting may not fit whole.

#### Pick a meeting instead of dropping a file

With Tinkjam Sync running on the computer where Scribe runs, the board lists your recent meetings
itself. Choose the meeting button at the top of the board, open the command menu and choose
**Meetings**, or right-click the board and choose **Add from a meeting**. The list shows your 50
newest meetings, with their day and who was in them. **Add to board** runs your own agent: it
reads the call's whole transcript on your computer and writes the notes in one section, "Notes: "
and the call's name, the way live notes do. A bar under the top bar shows it working, with
**Stop**. Without a Claude or Codex agent of yours on the board, for a call on another of your
computers, or with an older Tinkjam Sync, Add puts the meeting's note down as dropping it does, and
a meeting Scribe has not enhanced yet says "Enhance it in Scribe first".

Live notes and Add keep one section a call. When live notes already wrote a section for the call,
Add carries on in it from where they stopped, and a call whose notes are done is only shown.

The list is read from each of your computers running Tinkjam Sync, and names the computer: what
Scribe is recording there, that it is not recording, that Scribe is not on it, or that the
computer is offline. Meetings you record on a computer without Tinkjam Sync do not show: run it
there too. Other people on the board do not see your list, and they see only what you add.
Tinkjam reads the folder Scribe keeps its notes in and changes nothing there.

#### Add a note you share in Scribe

Under **Shared notes**, Meetings also lists the notes you share with other people in Scribe that
are not calls you recorded: a note you opened from someone's link, or one of your own. **Add**
puts the note on the board as one section. Where Scribe wrote a note from it, that note comes in
as a meeting note does. Otherwise what people typed comes in as it is: a blue note for each
heading over a note for each line under it, and the lines before the first heading under "Notes".

Tinkjam reads the copy on your computer, which Scribe updates only while you have the note open
there. Open the note in Scribe first to get its latest text. A "Note to Self" section stays in
Scribe. Other people wrote in a shared note, so it is never given to an agent: adding it starts
no agent, and it cannot go with a prompt. A call you recorded and also shared is in the list of
meetings, not here. Needs the next Tinkjam Sync update on the computer where Scribe runs.

#### Link the call you are recording

When Scribe starts recording while you have a board open, a note under the top bar asks once
whether to link the meeting to this board. **Link** makes you the board's note-taker for it: the
meeting button at the top shows it, red while it records, and everyone else on the board sees
"(your name) is taking notes". If your agent is on the board, linking also starts live notes for
the call. Someone else recording the same call is not asked, and can choose **Take over** beside
their recording under **Meetings**. When a linked call ends and Scribe has enhanced it, the board
offers to add its notes. **Unlink** under **Meetings** ends the link. On a board
kept on a computer with an older Tinkjam Sync, the link is kept in your browser and only you see
it.

#### When a call ends

While a board is open and a call you are recording in Scribe ends, the board waits for Scribe to
enhance it, for up to ten minutes. Then one note under the top bar asks whether to put the call's
notes on this board. **Add** does it; **Not now** closes the note. Each call is
offered once in a browser, and nothing is added unless you press Add.

#### Ask your agent about a meeting

Choose **Ask your agent** beside a meeting in the list, or **Ask your agent about this meeting**
in the menu of a section that came from one. The meeting then shows as a chip above the prompt of
one of your own agent boxes, under "Goes with the next prompt". Remove it with its x if you
change your mind. Nothing is sent until you press Send.

When you send, your agent gets the meeting's enhanced note and is told where the transcript is on
your computer, so it can read the parts it needs. The transcript is never put on the board or sent
to Tinkjam, and a meeting never goes to anyone else's agent: not the board owner's, and not in a
request you send them. The agent has to run on the computer where Scribe runs. If it runs on
another one, Tinkjam says so and sends nothing.

A section keeps which meeting it came from, so anyone on the board can ask their own agent about
it, from any browser. Their agent needs the same meeting in Scribe on the computer it runs on. A
copy of the board leaves the meeting out.

#### Live notes while a call goes on

Linking a call you record starts live notes for it. To have each call Scribe records linked by
itself, choose **Turn on** beside live notes under **Meetings**. While a linked call records on the
computer your agent runs on, your own agent keeps one section, "Notes: " and the call's name, up
to date about once a minute: tasks,
decisions, open questions and key points, edited and merged as the call goes on. When the call
ends it makes one last update and stops. Each update runs your agent once, on your own plan, and
is skipped when little was said or your agent is busy.

A bar under the top bar says live notes are on and when they last updated. **Stop** stops them for
this call and **Resume** picks it up again; **Turn off** stops them on this board. They run in one
open tab of the board in this browser, stop when you close it, and stop after 3 hours of one call.

Your agent gets the new part of the transcript and the cards live notes wrote. Nothing else on the
board goes to it, not even a card someone else added to the section or a card someone changed:
live notes leave those alone. Its update runs with every tool off, so it cannot read the board.
Live notes need the newest Tinkjam Sync on the computer where Scribe runs, and a Claude or Codex
agent.

#### Act on requests in the call

With **Act on requests in the call** turned on under **Meetings**, your agent also does what people
in a linked call ask of the board, such as "put these on slides" or "make a page comparing the
plans". Anyone in the call can ask, with no special words, and each request runs your agent on your
own plan. It is off until you turn it on, works only on this board, and only while you are the
note-taker of the call linked to it.

Each request runs in your box "Requests from the call", one at a time. A bar under the top bar says
who asked, in their words, with **Stop** while it runs and **Undo** once it is done. Up to three wait
their turn, and your agent takes at most 20 requests in one call. That box can use the board and
nothing else: not your files, email, the web or other apps. It also runs without your Claude
settings, hooks, plugins and skills, and the box stays that way even after the call: it cannot be
forked. Things people say they will do themselves stay tasks. It needs a Claude agent on Claude Code
2.1.248 or newer, signed in to Claude itself (not through an API key kept in Claude's settings) and the newest Tinkjam Sync.

#### When Tinkjam does not find Scribe

Tinkjam looks for Scribe's folder where Scribe's settings say, then in Documents, and on Windows in
OneDrive's Documents. If your meetings do not show, open **Meetings** and enter the folder Scribe
keeps them in under **Your Scribe folder**.

### Bring documents in with your agent

Many sources (Linear, GitHub, Notion, Jira, Superhuman, private Google Docs) do not show inside a
link card. To let everyone read one, choose **Bring in with my agent** on its link card, or
**Add and bring in** when you add the link from the toolbar. Tinkjam writes a prompt in one of
your own agent boxes (the one you selected, else the one you used last; with several it asks
which) asking your agent to open the link with the tools you connected to it (a
Linear or Google Drive connection, for example) and write a snapshot of it: for an issue its
status, assignee and latest comments, for a spreadsheet its sheets and first rows, for a design
its pages and frames. Read the prompt, change it if you like, and press **Send**; nothing runs
before that, and only your own agent and your own access are used. Without an agent on the board,
the button offers to bring yours first.

The reply becomes a page beside the link card, joined to it by a line, that everyone can
read. It says what it is a snapshot of, whose agent read it and how long ago, with **Open source**
to go to the original. **Refresh** asks your own agent to read it again into the same card; the
earlier snapshots stay in its **History**. A snapshot counts toward the board's 6
pages. A line from a snapshot, or from its link card, into an agent box sends what the
snapshot says with that box's next prompt; a long one is cut to its start, and the agent is told
so.

### Code windows

A **Code** window shows what an agent box's agent changed: each file with its lines added and
removed, and a file's diff when you click it. Add one from the board's tools and draw a line to it
from an agent box, or choose **New code window** on the box. It updates each time the box's turn
ends; **Last turn only** narrows it to that turn. Everyone in the room sees the file list. A diff
is read from the machine that ran the agent, so the diffs of a guest's box open only on that
guest's own machine. A board holds up to 6 code windows, a window lists up to 50 files, and a very
large file says it is too large to show. Code windows and GitHub pull request windows are read from
a computer, so only a board kept on one offers them.

### Pull request windows

A **Pull request** window shows one GitHub pull request, kept current: its title, whether it is
open, a draft, merged or closed, its checks (and which are failing), commits, files and lines
changed, and its branches. Choose **GitHub pull request** in the board's tools and paste its address,
paste a pull request address on the board, or choose **Show pull request** on an agent box whose
thread has one. Only the owner's Tinkjam reads GitHub, with the owner's own sign-in, so guests need
no GitHub access, and a pull request the owner's account cannot see says so. It reads again when
added, when anyone chooses **Refresh**, and every few minutes while someone has the board open.
A board holds up to 10 pull request windows.

### Take a task to your agent

Choose **Take it to my agent** on a task, or drag it onto your own agent's card (the owner's is
the thread's card), to make it yours and put its text in your own message box. For the owner, that is the shared thread, where the
message box says sending it answers the task; dismiss that notice, or clear the draft, and the
message answers nothing. A guest's own Tinkjam opens on the thread they
[continued on their machine](#continue-on-your-own-machine) from this room, joining first if they
have not. Nothing runs until you send it. While a guest's agent works on the task, its card says
so; when that turn finishes, the card shows **Answered by** their agent, or the owner's, with the
start of its reply, and the task is in progress until someone ticks it off. An interrupted or
failed turn leaves the task unanswered, and nobody's turn answers a task someone else has.

### Run tasks with an agent

To hand tasks to agents in one step, select them and choose **Run with an agent** on the
selection bar or in the right-click menu, choose **Run with an agent** on one task, or choose
**Run this section's tasks** in a section's menu. **One box for all** sends them, in order, as one
prompt to one of your agent boxes that is not busy, or to a new one. **A box per task** puts each
in a new agent box of its own beside it, up to 4 at once. The model shown is the one they run on.
A guest's run waits for the owner like any other prompt of theirs, unless it runs on their own
machine.

Each task being run shows its box's name and how it is going, such as **Working**, **Waiting for
the owner** or **Didn't finish**; click it to go to the box. Running a task puts it in progress;
when the box's turn finishes, the box answers it, and it stays in progress until someone ticks it
off. Whoever runs the box's agent can **Stop** it from the task; a stopped or failed run leaves the
task open, and **Clear** takes its mark off. Tasks run only in your own agent boxes, not in the
room thread's own card; use **Take it to my agent** for that.

### Plan the work

**Plan** in the board's header shows the board's tasks as columns: **To do**, **In progress** and
**Done**. They are the same tasks as on the board, so ticking a task on the board moves it to Done,
and moving it here changes it there, for everyone. Drag a card to another column or place, or use
its menu's **Move to**. **Add a task** at the bottom of a column, or press **C**, adds it there and
on the board, in rows with the other tasks; in a section, the section grows to hold it. Click a card
to change its text, status, assignee, priority or due day; **Show on board** goes to its card, and
**Run with an agent** runs it as on the board. Search, a person (pick **You** for your own) and
**Hide done** narrow what shows, and each column sorts by its own order, priority or due date. Shift-click or
Ctrl-click cards to pick several, then **Move to** moves them together. **List** shows the same
tasks as rows. The address keeps which view is open, so a link to the Plan opens the Plan.

On a cloud board, **Make it a task** in a note's menu turns the note into a task in To do, with its
words and place. Select several notes and choose **Make tasks** to turn them all; Undo turns them
back into notes.

**Chats** in the board's header lists every agent on the board, yours first and then each other
person's under their name, with what it is doing now. Pick one of yours to work in its whole
conversation, as when it is open beside the board. Someone else's agent shows only what its box
shows everyone, and takes no prompt from you: only its person sends it work. **Go to it on the
board** returns to its box, and **Open in Chats** on a box or in **Agents** brings you here.
Double-click a page or slide, or choose **Open in Chats** in its menu, to open it here beside your
agent that works on it. It waits in that agent's message box: your next message goes with it, and
the reply rewrites it on the board. Nothing is sent until you press Send.

### See where everyone's code is

The thread's card shows the branch the owner's thread works on and whether it is pushed, and each
guest's agent card shows the same for the thread on their machine, for example
`fix/login · 2 commits not pushed`. On a pushed branch, **Copy fetch command** copies the git
commands that fetch it and switch to it. When that machine knows of an open pull request for the
branch, the card links to it. On the owner's board, when the thread's branch has commits and no
pull request, **Open pull request** on the thread's card pushes it and opens one, as the thread's
git action does.

To comment on one message, choose **Comment for the room** beside it in the shared thread. That
comment is a single note, not a [comment thread](#comment-threads): it takes no replies, shows
under that message for everyone, and on the board as a note with **Go to reply** and the start of the reply it is about;
its author or the owner deletes it from either place.

The board belongs to the room. Guests open the same one with **Board** in the thread's header, and
everyone sees a card land where it was dropped and a note once its author clicks away from it.
Anyone in the room can move, resize, connect and edit any card, and tick or assign any task; each
card names who added it. Only that person and the owner can delete a card, a comment included, or
rename an agent box. A board holds up to 100 notes, tasks, links, comments, comment threads,
pages and agent boxes of 800 characters, and 100 lines. Slides are counted apart. An agent sees a card only when it is [on a line into a box](#lines-between-cards) someone
prompts, and then only that person's own agent, or the owner's once the owner sends a guest's
message.

The board belongs to the thread, not to the link. Replacing the link, making a new one after it
expired, stopping sharing and archiving the thread all keep it: the next link opens on the same cards, lines, comment
threads and pages. While the thread is not shared you keep working on it alone, and your thread
boxes keep showing their turns. Its guests have to join again, as new people. What people from an earlier
link added stays under the name they had, but it is nobody's now, so only the owner can delete it,
and a task cannot be given to them. Their own agent boxes stay as cards showing their last turns,
and no one can prompt them; the owner's boxes keep their threads. To start over, choose **Clear
board** in the **Share with guests** dialog, which removes every card, line and comment thread for
everyone, including from a board kept while the thread is not shared. Removing a guest is
different: it removes what they added and leaves their tasks unassigned.

A thread that is shared or has a board shows a board button on its sidebar row, and the command
palette's **Open board of...** lists those threads. The board opens where you last left it on that
device, panned and zoomed the same, with the same conversation beside it; if that box or its thread
is gone, the thread's own conversation opens instead.

In the sidebar, the arrow on a board's row lists its pages, agents and sections without opening
the board. Choose one to open the board with that card in view and selected.

Someone who continued the thread on their own machine has the board in their own Tinkjam: **Board**
in the joined thread's header opens it, and their own boxes run on that machine.

## Boards in the cloud

A cloud board is kept by the board service instead of on your computer, so it opens and can be shared while every computer is off. **New board** makes a cloud board. To keep one on your computer instead, turn on **On this computer** when you choose a template; that computer must be on for others to open the board. New board remembers the place you last chose in this browser.

Everyone on a cloud board can edit it, rename it and copy its invite link from the header. The **here now** button there lists who is on the board. Anyone can **Leave board** from it. The person who made the board can also **Remove** someone, and **Delete board** deletes it for everyone. Signed in, a deleted board goes to **Recently deleted** on the boards home for 30 days. Nobody can open it meanwhile, by link or from Tinkjam Sync, and its maker can **Restore** it with its links and everyone on it, or **Delete forever** at once. After 30 days it is deleted for good, with its images and history. A board deleted while signed out is deleted for good at once. **Remove from my boards** on the home page or sidebar leaves a cloud board too; while its link sharing is on, its link brings you back.

**Make a copy** in a cloud board's menu on the home page or sidebar makes a new board of your own, "Copy of" its name, and opens it: its cards, sections, lines, images, pages and slides as they are now, as your own cards. Comments, votes and reactions, agent boxes and their conversations, and the people on the board stay behind. A copy of a workspace board goes in that workspace. Anyone who can edit a board can copy it; someone who can only look can when the board's maker turns on **Allow copies** in **Share**.

A cloud board holds up to 50 people; people watching from the view-only link do not count. When it is full, someone new joining takes the place of the person who joined longest ago without signing in, more than a week ago, and has only looked since: added, changed, voted on and reacted to nothing, brought no agent, and does not have the board open now. That person is taken off the board as if removed and can join again from the link. When nobody is like that, the link says the board is full, and its owner can remove people who no longer need it from **Share**.

### Link sharing

**Share** on a cloud board has two parts, as in most shared documents: **Link sharing** and the people on the board. Link sharing is one setting. **Anyone with the link can edit**: the invite link lets whoever opens it join under a name and change the board, and the view-only link lets anyone watch it. **Anyone with the link can view**: only the view-only link works. **Off**: no link lets anyone new in. Watching from the view-only link needs no name and no sign-in: viewers can move around, switch between Board, Plan and List, and open links and pages, but cannot change anything or bring an agent, and they show as a count ("3 viewing") rather than as people.

The person who made the board, and the owners of its workspace, change link sharing. It takes effect at once: turning it off, or down to view, stops the links letting anyone new in and closes the board for everyone watching from the view-only link when it goes off, while everyone already on the board keeps their own access. Turning it back on brings back the same links. **New link** on a link makes a new one and stops the old one.

In the list of people they also switch someone between **Can edit** and **Can view**, or remove them. That changes only that person's own access, never the links: while link sharing is on, someone removed can come back through a link they kept, and someone moved to view could join again with the invite link to edit. The list notes that, and the dialog offers to turn link sharing off, down to view or make new links in the same step.

Without signing in, your cloud boards live in this browser only. **Sign in** on the boards home keeps them with your account instead: the boards you make or join while signed in, and the ones this browser already had, show on every device where you sign in, and open there as the same person on the board. Signing out takes your boards, the ones this browser had before you signed in included, and your name off that browser; they stay with your account, so the next person to use it sees nothing of yours.

Signed in, the menu under your picture has **Your account**: the name everyone on your boards sees, your picture and sign-in details, and **Sign out**. Boards you are already on keep the name you joined them with. Deleting all your data in one step is not there yet; delete the boards you made, and leave the others, from each board's menu on the home. Deleted boards wait in **Recently deleted** for 30 days; **Delete forever** there removes one at once.

### Workspaces

Signed in, a workspace keeps a team's cloud boards together. Choose **New workspace** in the menu at the top of the boards home, name it and pick a colour. That menu also switches the home and the sidebar between **All boards**, **My boards** and each workspace. **New board** while a workspace is shown puts the board in it; **Move to workspace** in a board's menu moves one you made.

Everyone in a workspace sees its boards and opens them as themselves, without the board's invite link. To bring people in, choose **People**, then **Copy invite link**, and send the link yourself: Tinkjam does not send emails. Whoever opens it signs in, if they have not, and chooses **Join**. An owner can make a **New link**, which stops the old one, or **Turn off link**.

An owner can make someone else an owner, remove someone, or delete the workspace; anyone can leave it. Someone removed, or who left, can no longer open its boards, and their cards on them stay. The last owner must make someone else an owner, or delete the workspace, before leaving. Deleting a workspace does not delete its boards: they stay with everyone already on them. A workspace holds up to 50 people and 500 boards.

### Mentions, your inbox and My tasks

Type `@` in a note, a task, a comment or a reply to pick someone on the board, or in its workspace; use the arrow keys and Enter, or click. Their name shows in their colour, and a mention of you is outlined. A mention only tells that person: it never reaches anyone's agent.

Signed in, the bell on the boards home and in a board's header is your inbox. It shows when someone mentions you, gives you a task, replies to a comment you started, asks to edit a board you manage, or changes what you can do. Choose an item to open its board on that card, or the Plan with that task open; **Mark all read** clears the count. Items stay for 30 days. A board with something new for you has a dot on the home. **My tasks** on the home lists every task given to you, by board.

Someone signed in who can only view a board can choose **Ask for edit access**, with a short note if they like. Whoever made the board, and the owners of its workspace, get it in their inbox with **Approve** and **Decline**; approving lets them edit at once, on the page they have open. One request per person per board can wait at a time. On a board kept on a computer, mentions show, but nothing goes to an inbox.

When you sign up from Boards, Tinkjam opens a board you can edit and share right away. To add your agent, choose **Agent box** and follow the Tinkjam Sync steps if you need to connect your computer. You can also choose **Connect a computer** in the sidebar.

A cloud board has no agent of its own. Each person brings theirs. When you make a cloud board and this browser has one computer connected, your agent comes along by itself, so **Agent box** and **Ask an agent** work at once. Otherwise, or on a board someone invited you to, choose **Agent box**, **Ask an agent** or **Attach my agent**. **Bring your agent** lists your computers with whether each is online; choose **Bring my agent** on one and your agent's box appears in the middle of your view, ready for your first prompt, in no project or the project you pick (the next time, the one you picked last). Your agent boxes then run on that computer, and only you can prompt them. A box whose person is not on the board shows **Offline**.

### Timer

**Timer** in a cloud board's header starts a countdown everyone on the board sees: pick 1, 3, 5 or 10 minutes, or type any number up to 120. Anyone who can edit the board can open the timer to **Pause**, **Resume**, **Add 1 minute** or **Stop timer**; people who can only look see it count down. When it runs out it shows **Time's up** for a minute and plays a short sound, once, for everyone who had the board open while it ran. The speaker button beside the timer mutes that sound in this browser. The timer keeps running through a page reload, but it is not part of the board: it is gone once the time is up, and a restart of the board service can end it early.

### Dot votes

**Dot vote** in a cloud board's header starts one. Write the question, choose how many votes each person gets (3 unless you change it, up to 10), what to vote on (the selected cards, the selected section's cards, or every card on the board) and when it ends: when you end it, when the timer already running runs out, or after some minutes, which starts the timer too.

While the vote is on, a banner shows the question and how many votes you have left. Click a card to put a vote on it; you can put several on one card. Right-click or Alt-click a card, or press **−** on it, to take a vote back. You only see your own dots: nobody, not even whoever started the vote, sees anyone else's votes until it ends. Only people who can edit the board vote.

Whoever started the vote, or the board's maker or an owner of its workspace, chooses **End and show results**, or the timer ends it. Everyone sees the results at once: each card shows its votes, and the banner names the card with the most. The votes stay on the cards as their 👍, in place of the +1s those cards had before, so **Sort by votes** works on them; the banner offers it for a section or selected cards. After a vote on the whole board, a board with sections offers **Sort each section by votes** instead: each section's cards are sorted inside it, a section grows to hold them, cards in no section stay where they are, and one Undo puts everything back. **Cancel vote** ends a vote without keeping any votes. One vote runs on a board at a time.

Boards kept on a computer have neither the timer nor dot votes yet.

### Get deleted cards back

**Recently deleted** in the board menu, or in the command menu (Ctrl+K), lists the cards deleted from a cloud board in the last 30 days, newest first, grouped by who deleted them and when. **Restore all** puts a group back, or **Restore** one card of it. Cards go back where they were, even if something is there now, with their reactions, comments' replies and the lines whose other card is on the board. They stay the cards of whoever added them. Your Undo takes a restore back while nobody has changed those cards since.

Anyone who can edit the board can restore. If the board is full, the cards that did not fit stay in the list. A board keeps its last 500 deleted cards. Agent boxes, code windows and pull request windows are not kept, and neither are the cards of someone removed from the board. Boards kept on a computer do not have Recently deleted.

### Connect your computer with Tinkjam Sync

Your agents, such as Claude Code or Codex, are programs on your computer, so a browser cannot run them by itself. Tinkjam Sync is a small app that connects them to your account.

On a Mac or a Windows PC, choose **Bring your agent** (or **Connect a computer**). On Windows, download Tinkjam Sync and open it. On a Mac, open Terminal, paste the line shown there (`curl -fsSL https://tinkjam.com/downloads/install.sh | bash`) and press Return; it asks for no password. Your browser opens by itself: sign in and choose **Approve this computer**. Tinkjam Sync then sits in the menu bar or the system tray, starts with your computer and keeps itself up to date. Its menu shows whether it is connected, and has **Disconnect** and **Quit**. Only one Tinkjam Sync runs per computer, and it replaces any older setup it finds.

You can also have a coding agent install it: copy the prompt under **Or have your coding agent install it** and send it to Claude Code or Codex.

On Linux, download Tinkjam Sync from [tinkjam.com/download](https://tinkjam.com/download) as an AppImage, a .deb or a .rpm, and open it. The page links the checksums of each file.

Tinkjam Sync runs agents on your computer under your own Claude or Codex sign-in, and they can use what those agents can there. Nothing anyone else writes reaches your agent unless you press **Send**. To disconnect the computer from your account, choose **Disconnect** in Tinkjam Sync's menu.

To remove Tinkjam Sync, disconnect the computer first, so your boards stop listing it. Then, on Windows, open Settings, go to Apps, then Installed apps, and uninstall Tinkjam Sync. On a Mac, choose **Quit** in its menu and move Tinkjam Sync from Applications to the Trash. On Linux, an AppImage has **Remove Tinkjam Sync from this computer** in its settings; remove a .deb or .rpm with your package manager, then log out and in again. The `.tinkjam` folder in your home folder stays, with its log: delete it yourself if you want it gone.

Templates that use the board's own thread, code windows and pull request windows are only on boards kept on a computer.

## Remove a guest

On web, click the guest names in the thread header and choose **Remove** under the guest. They lose
access at once and the messages they had waiting are deleted. Guests have no account, so the link
also stops letting new people in; otherwise the same person could join again under another name.
Everyone else stays. To invite someone after that, create a new link and send it to all of them.

## Let a guest send without asking

On web, click the guest names in the thread header and turn on **Send without asking** for a guest
you trust. Their messages then go to the agent as soon as they send them, queued behind any turn
that is running, and the agent is told you did not read them first. Turn it off to go back to
approving each one.

This works only while the thread's provider is Claude or Codex signed in with an API key. Claude
and ChatGPT plans cover your own prompts, not someone else's, so on a plan sign-in every guest
message still waits for you. Other providers always wait.

A trusted guest's message runs with the thread's current permission mode before you see it. In
full access that lets them have the agent run anything on your machine, so trust only people you
would hand your terminal to, and prefer a mode that asks before acting. Their usage is billed to
your key.

### Approve contributors once

A typed name proves nothing, so the switch above is per guest and per link. To approve someone
for every link, list their GitHub username under **Settings → Labs → Guest links → Approved
contributors**. When they join a link and choose **Sign in** (with the GitHub mark) in the shared thread, their
browser goes to GitHub and comes back, and from then on their messages are sent without asking on
that thread. You can also approve a signed-in guest from the guest names in the thread header.

The first sign-in ties the username to that GitHub account, so someone who takes the username later
is not approved. Removing a username applies to links that person joins afterwards; turn off
**Send without asking** on a thread to stop them there now. The same API key rule applies.

The shared thread offers the sign-in only when the server that runs the thread was started with a
GitHub app's client ID in `T3CODE_GITHUB_APP_CLIENT_ID` and its client secret in
`T3CODE_GITHUB_APP_CLIENT_SECRET`. The app must list
`https://<your Tinkjam Connect host>/api/guest/sign-in/callback` as a callback URL. Tinkjam asks GitHub
for no permissions, reads the guest's username and account number, then discards the token.

## Continue on your own machine

A guest who has Tinkjam can take the thread to their own machine. On the shared thread's page,
choose **Continue on my machine**. It opens Tinkjam, which asks before it contacts the owner's
machine, then shows what comes over and offers:

- **Join with the code**, when you have the same repository on a connected machine. Your thread
  starts in a new worktree from the owner's branch, as its remote has it, and your setup script
  runs on it. Tinkjam tells you when the owner has work that is not pushed yet, because you will
  not get that work.
- **Conversation only**, which starts a thread without a project.

You get your own thread with the conversation as its history, and the agent is handed that history
on your first message. Your turns run on your machine, with your own provider login, model, and
permission mode, so this works on a Claude or ChatGPT plan. Share code back the usual way, with a
branch or a pull request.

The shared thread comes along too: the Tinkjam you joined in lists it under **Shared with me**,
signed in as the same guest, so you read the room and use its [board](#see-the-room-as-a-board)
beside your own thread. **Board** in your joined thread's header opens it. A thread you joined
before this existed has no **Board** button; its board stays where you opened the guest link.

A task someone took to their agent from the board joins the same way,
then lands as a draft in the joined thread; see [Take a task to your agent](#take-a-task-to-your-agent).

### Your turns show in the room

The thread stays connected to the room it came from. When a turn starts in it, Tinkjam tells the
owner's machine your agent is working and on what prompt; when the turn finishes, it sends the
prompt and your agent's final reply. With each, it also sends your thread's branch name, whether
it is pushed, and any open pull request for it, so the room can
[see where your code is](#see-where-everyones-code-is), and which task the turn answers, if you
took one. The owner and every guest see them as your agent's, for example **Sam's agent**. Tinkjam
tells you this before you
join, and the thread header says **Your turns show in the room** while it is on. Choose **Leave
room** there to stop; your thread keeps working as a plain copy, and what the room already shows
stays until the owner stops sharing.

A turn in the thread behind one of your [agent boxes](#agent-boxes) also says, while it runs,
what your agent is doing in a few words ("Thinking", "Running a command", "Waiting for
approval") and its reply as far as it is written, so the room can watch the box and its page.

Only that goes back: no files, command output, reasoning, or diffs. A long prompt or reply is
shortened, and the room keeps the 10 most recent turns from all guests. A turn you interrupt, or
one that fails, is not sent, and the room stops showing your agent as working. The room forgets
that your agent is working, and the prompt it showed, once the turn ends or your machine stops
saying so for 10 minutes; neither is kept. The connection ends on its own when the link expires, the owner stops
sharing, or the owner removes you. If the owner extends the link, your machine learns the new end
the next time it posts to the room.

For the owner: a guest's turn is only shown. It never starts a turn on your thread and your agent
never receives it, so nothing a guest runs is billed to you or counted as your prompt. To act on
it, write your own message. Removing a guest also removes the turns they posted.

### Catch up on the room

Your thread does not update by itself when the owner's thread or other guests move on. Choose
**Catch up** in the thread header, or above the composer in the mobile app, to bring over what the
room said since you joined or last caught up: the owner's messages, their agent's final replies,
guest messages the owner sent, and other guests' own turns. Your own turns are left out. A reply
from the owner's agent comes over once its turn has ended, so a turn still running when you catch
up arrives with the next one.

Nothing runs when you catch up. The updates appear as a **Room updates** chip in your next message;
open it to read them, remove it if you do not want them, and send the message yourself. Your agent
reads them as what other people and their agents said, not as your instructions, so say in your
message what you want done with them. Removing the chip does not bring those updates back on the
next catch-up; the shared page still shows them.

**Summarize what I missed**, beside Catch up in the thread header, catches up the same way and
also writes a request in your composer asking your agent to summarize the updates: what was decided,
what changed, open questions, and anything addressed to you. Edit it or send it as it is; if the
room has nothing new, nothing is written.

One catch-up brings at most the 50 most recent updates, as text only, and shortens long ones; the
chip says when something was cut. If the room has ended or the owner removed you, the header stops
saying you are in it.

The copy holds the messages you could see when you chose it, up to the most recent 400. Images and
other files in them stay behind. The link Tinkjam opens is good for 10 minutes; choose **Continue
on my machine** again if it runs out. Joining works on desktop and web, not yet in the mobile app.
A thread you already joined shows **Catch up** and **Leave room** above the composer there; the
mobile app does not show guests' own turns.

## What a guest sees

A guest gets Tinkjam in their browser with the thread in the sidebar, under **Shared with me**. To
put your name over your threads there, set **Settings → Labs → Guest links → Name shown to
guests**; a guest sees a new name the next time they open the thread. Threads from other links they joined in that browser
are listed there too, and someone who uses Tinkjam with their own machines sees shared threads
beside their own. A shared thread is listed for as long as its link lasts.

A guest sees the thread's recent history and everything after, in the same timeline you see, as
it streams: messages and their files, the agent's replies with the images they show from your
machine, its reasoning, plans, questions, and its work, with command output when they expand a
command. Their composer shows the thread's model, but they cannot change it. They do not see
diffs, and they cannot act on the thread: no forking, reverting, opening files on your machine,
stopping a turn, or answering the agent for you. Nothing else on your machine is listed for them:
no other thread, project, terminal, or setting.

Guests also see each other's names, who is away, the messages each of them has waiting, and the
turns guests [ran on their own machines](#your-turns-show-in-the-room). On the board they see the
branch your thread works on, whether it is pushed, and its open pull request.

Anything the agent read or printed can show, such as a value from a file, and a guest can
[take a copy of the conversation](#continue-on-your-own-machine) that stays with them after you stop
sharing. Share only threads you are comfortable showing.

### Where the link opens

A guest link normally opens on your machine's Tinkjam Connect address. If you run a hosted copy of the
Tinkjam web app, start the server with its address in `T3CODE_HOSTED_APP_URL` (for example
`https://app.example.org`) and new links open there instead, naming your machine:
`https://app.example.org/guest?host=<your Tinkjam Connect host>#<invite>`.

With a hosted app, the link you copy is a short readable one, such as
`https://app.example.org/r/tulip-otter-harbor`. Tinkjam Connect keeps what the name stands for until the
link expires, and the hosted app looks it up. The name is the key to the thread, so treat it like
the full link.

The hosted app follows a link only to a machine in its own Tinkjam Connect domain: with the app at
`app.example.org`, that is `<name>.example.org`. Build the hosted app with `VITE_GUEST_HOST_ZONE`
set to the domain if your machines' addresses are somewhere else. A link that names any other
host is refused before anything is sent to it.

The guest's browser keeps a token for each thread it joined, in the hosted app's storage. The
token lasts as long as the link, reads that one thread, and sends messages for you to approve;
it does not sign in to your machine.

## Guest attachments

Guests can attach images and other files to a message: use the paperclip, paste, or drop them on
the message box. A message holds up to 4 files and 10 MB in total. Images must be PNG, JPEG, GIF, or
WebP. Each guest can have 3 messages waiting for you, and the files of all waiting messages can
total 20 MB; guests can send more once you send or dismiss some.

Dismissing a message, ending the link, or archiving the thread deletes the files of messages that
still wait. A sent message keeps its files, like any message in the thread.

The guest's text and files run with the thread's current permission mode once you send them. Check
them before you choose **Send**, as you would anything pasted from a chat.
