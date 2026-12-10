import * as Schema from "effect/Schema";

import { useLocalStorage } from "./hooks/useLocalStorage";

export interface WhatsNewEntry {
  /** Day it shipped, `YYYY-MM-DD`. */
  readonly date: string;
  readonly title: string;
  readonly items: ReadonlyArray<string>;
}

/** Newest first. Shortcuts are written for Windows and Linux with the Mac key in brackets. */
export const WHATS_NEW: ReadonlyArray<WhatsNewEntry> = [
  {
    date: "2026-12-10",
    title: "Recently deleted, and a board from the start",
    items: [
      "Deleting a board you made while signed in moves it to Recently deleted on Boards. Nobody can open it there; you can restore it, with its links and people, for 30 days, or delete it forever.",
      "A new account now opens straight onto a board you can use and share. Tinkjam asks you to connect your computer with Tinkjam Sync when you first add your agent.",
      "A board saved in Tinkjam now holds 130 cards, up from 100. Boards kept on a computer still hold 100.",
      "Make a copy no longer leaves a grey note where each agent box was.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Agents make artifacts on the board, and keep it tidy",
    items: [
      "Agents never put a card on top of another one. What they add is laid out one screen tall and runs to the right, so you read across instead of scrolling down; a new part of the project starts a new row below.",
      "Ask your agent for a phone screen, a web page or something in between, and its artifact is sized for that: phone-shaped, wide enough for a desktop layout, or in between. Resized inside a section, the section grows to hold it. Needs the latest Tinkjam Sync.",
      "Tidy fits each column to its own cards, so a wide card no longer spreads every column apart.",
      "Ask your agent for a page, a doc or a prototype on the board and it adds an artifact with it. Ask it to change one and it reads the page first, then rewrites it; it can also fill an empty artifact you drew, and Undo empties it again. An artifact that goes to someone else's agent stays theirs to change. Needs the latest Tinkjam Sync.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Board fixes: letter keys, clear space for new notes, and lines that go round cards",
    items: [
      "Select a note and press a letter such as L or T and the tool runs, as the toolbar shows; the letter no longer ends up in the note. Press Enter or double-click to write in it.",
      "Press N on a full board and the new note goes to the nearest clear spot, and the board moves to show it, instead of landing on top of a card.",
      "Vote, react and colour now show above a note when you point at it, not over its words. Delete is in the selection bar, the card's menu and the Delete key.",
      "When the section would also take in a card you did not select, the cards you picked are tidied into clear space first, in the same undo.",
      "A note holds 800 characters. A paste that does not fit now says how much went in, and near the end of a note a quiet count shows how many characters are left.",
      "A curved line that would run through a card between its two ends now leaves by the sides that keep it clear.",
      "On Boards, each board's picture now fills its tile instead of sitting small in the middle.",
      "Shift+2 zooms to what you selected. Click the zoom percentage for Fit board, Zoom to selection and 100%. The board now zooms from 5% to 400%.",
      "Drop several images at once and each one is added, in a row, clear of other cards.",
      "Make a copy is in a cloud board's menu on Boards. The copy keeps its cards, sections, lines, pages, slides and images, without comments, votes or agents. Anyone who can edit a board can copy it; people who can only look need Allow copies.",
      "Ctrl+A selects sections too, so moving everything keeps each section with its cards.",
      "Undo takes back a move even when a teammate has since changed the words on one of the cards, and keeps their words.",
      "When the board does not take a slide save, the slide editor says Not saved and offers Retry, instead of Saved.",
      "Tabbing from an artifact's text to Cancel no longer saves it.",
      "A toast's Undo goes away once a newer edit means it could no longer bring the card back.",
      "Delete with only someone else's cards selected now says why nothing went.",
      "Download board as PNG shows a page's words instead of its HTML.",
      "A section added from a Scribe meeting remembers its meeting on the board, so Ask your agent about this meeting works from any browser. Decisions and shout-outs from a meeting are now the size of a note you add yourself.",
    ],
  },
  {
    date: "2026-12-08",
    title:
      "Code view, your Scribe meetings, a new Tinkjam Sync, and everyone sees when an agent waits",
    items: [
      "Chats in the sidebar lists your agents' conversations on boards again, beside your own chats, newest first. One on a board has a robot icon instead of a speech bubble. Click one to open the whole conversation.",
      "With Tinkjam Sync running on the computer where Scribe runs, a board lists your recent meetings from Scribe: open the command menu and choose Meetings, or right-click the board and choose Add from a meeting. Pick one and its decisions, tasks and shout-outs go down as one section. When a call you recorded ends while a board is open and Scribe has enhanced it, the board asks once whether to add it. Nothing is added unless you press Add.",
      "Choose Ask your agent in the list of meetings, or Ask your agent about this meeting in the menu of a section that came from one. The meeting shows as a chip on your agent's next prompt, and you can remove it before you send. When you press Send, your agent gets the meeting's note from Scribe on your computer and can read the transcript there. The transcript is never put on the board, and no one else's agent gets the meeting.",
      "The new Tinkjam Sync is out. With it on your computer, the Chats list shows the chats on that computer, others see when your agent waits for you, and a board kept on your computer takes notes past 280 characters and 100 cards.",
      "Drop a Scribe meeting note (the enhanced.md file in a call's folder) on a board, or paste its text, and it becomes one section named after the meeting. Each decision is a note, each action item is a task, ticked if it was ticked in Scribe, and the shout-outs are one note. A task is given to the person on the board whose name matches its owner; when nobody or more than one person matches, the owner's name stays at the start of the task. One undo takes it all back. Only decisions, action items and shout-outs come onto the board: the rest of the note and the transcript stay in Scribe, and no agent is started or sent anything. On a board kept on someone's computer, long lines are cut at 280 characters and a very long meeting may not fit whole; the board says how many were left out.",
      "Next to Board, Plan and List, a board now has Code. It lists every agent on the board, yours first and then each other person's under their name, with its model, what it is doing now and when it last did something. An agent of yours that waits for you is marked. Pick one of yours to work in its whole conversation, with approvals, changes and Stop; pick someone else's to read what the board shows everyone about it. An agent connected to an artifact shows it beside the conversation, updating as the agent rewrites it; with several, pick which one to see. Slides of one deck show as the deck, every slide in one scrolling column. A slide with no title is now named by its place in its deck, Slide 1, Slide 2, wherever the board names it. Go to it on the board takes you back to its box, and Open in Code on an agent box or in the Agents list brings you here. On a phone it is the list first, then the conversation. Fold the list of agents to a strip of faces, or drag its edge, and drag the artifact's edge as wide as you like; the conversation keeps room to read.",
      "When an agent stopped to ask its person to approve something, other people on the board could keep seeing Thinking on its box. Its box now says it is waiting. This comes with the next Tinkjam Sync update on that person's computer.",
      "When an agent made many changes to a board in one go, as Codex agents usually do, a few cards moved and the rest changed all at once. Now every card in view appears, moves or is outlined in turn, in the order the agent changed it, over about four seconds, and the agent's cursor goes to a few of them. This needs no Tinkjam Sync update.",
    ],
  },
  {
    date: "2026-12-07",
    title: "Chats, following from the list, pasted images and longer notes",
    items: [
      "Chat with your agent on its own, away from any board. Chats sit under Boards in the sidebar, newest first: press New chat to start one. A chat works in the folder you used last, or asks which one. It needs your computer connected.",
      "Click the faces at the top of a board, then click a person or an agent to follow their view; click them again, move the board yourself or press Escape to stop. The list says Following, and their face at the top gets a ring. Following an agent takes you to it straight away.",
      "Paste an image or a GIF onto a board, or drop an image file on it, and it goes down as a picture card where your pointer is. GIFs keep moving, and a picture keeps its shape when you resize it. When what you copied has words as well, such as spreadsheet cells, the words go down instead. A board kept on someone's computer cannot keep pictures yet, and says so.",
      "A note now holds 800 characters, up from 280. Its words get smaller to fit the note, and past the smallest size it scrolls. On a board kept on someone's computer, a note past 280 characters needs the newest Tinkjam Sync there.",
      "A line between cards that touch or overlap now goes round them or over the gap instead of looping back through both, and a line from a card to the section it sits in meets the nearest edge.",
      "A board now holds 100 cards, up from 50. A board kept on someone's computer holds 50 until the newest Tinkjam Sync is there.",
      "Ask an agent about every card in a section, or run all of a section's tasks, and they go along one line from the section instead of a line from each. A comment thread pinned inside a section now goes with the section's line too.",
      "A profile picture with see-through parts no longer shows your initial or colour behind it.",
      "Tick a task, or move it to Done in the Plan, and its line to an agent goes, so the agent is no longer given it. A section's line stays until every card in it is a done task. Undo puts the line back. A task your agent ticks leaves your agent the same way; on a board kept on someone's computer that needs the newest Tinkjam Sync there.",
      "Signed in, joining a board no longer counts against everyone else on your network, so a whole room can join one board at once.",
      "Every link Tinkjam copies now starts with tinkjam.com. Older trellium.org links still open.",
    ],
  },
  {
    date: "2026-12-05",
    title: "Alerts when your agent waits, an Agent tab for slides, and profile pictures",
    items: [
      "When one of your agents waits for you to approve a command, or asks you something, a note under the top bar says so on every page, the slide editor included, and the tab title starts with Needs you. Review shows the command in full with Approve and Decline; Go to agent takes you to it. You can also have your computer tell you while Tinkjam is in the background.",
      "The slide editor's side panel now has Design, Animate, Comments and Agent. Agent shows one of your agents: what it said, what it is doing now with Stop, and its requests to approve. Ask it about the slide from there. Ask an agent and the A key open it.",
      "With an agent's conversation open beside the board, double-click a slide and the editor opens on that agent's tab, with what you had typed and the slide as what you are asking about. Nothing goes until you press Send.",
      "Click the faces at the top of a board to see who is on it: you, the others, and each person's agents under them.",
      "People show their account picture wherever the board showed their initial. A card made by an agent shows the picture of the person whose agent it is, with a small mark for the kind of agent; point at it for the names.",
      "Ask your agent to delete slides and it can. The rest of the deck closes up. It will not delete a deck's last slide, a slide someone changed since it looked, or one someone has open. Undo on the board brings a deleted slide back where it was, with its comments and animations. Needs the newest Tinkjam Sync.",
      "Ask your agent to undo what it did and it can: anything it changed on the board, from notes and tasks to lines, slide pages and deleted slides. It only undoes its own work, and if someone changed one of those cards since, it leaves your change and says so. Needs the newest Tinkjam Sync.",
      "In an agent's conversation, the control for what it may do on your computer now always shows beside the model, not only when you changed it. While a command waits for you, the conversation's top line says Waiting for you to approve instead of Working.",
    ],
  },
  {
    date: "2026-12-04",
    title: "Safer undo, folders for your agent, and big boards no longer freeze",
    items: [
      "Undo no longer takes back part of your agent's work, which could leave cards scattered: if someone moved or edited one of its cards since, Undo leaves it and says so. An undo of your agent's work or of five cards or more says what it did, with Redo to put it back.",
      "Open the folder list beside a computer in Bring your agent and Tinkjam connects to that computer and shows its folders, with Add a folder or Git repository at the end. Before, a computer you had not used from this browser only showed No folder.",
      "Your agent's box shows the folder it works in, or No folder. Press it, or Change folder in Agents, and pick another; your agent comes back in a new box there.",
      "A large board no longer freezes for a moment each time you pause while zooming or scrolling, and its slides load a few at a time.",
    ],
  },
  {
    date: "2026-12-03",
    title: "Code folders, pull requests and smoother big boards",
    items: [
      "Scrolling, dragging and zooming a board with hundreds of cards no longer stutters: the board moves straight away and catches up the moment you stop.",
      "Bring your agent now has a folder list for every computer. Choose Add a folder to pick a folder on that computer or copy one from a Git address, and your agent works there.",
      "When the folder you pick is a Git repository, your agent works in its own copy on a new branch, started from the branch you have checked out. Your own files are left alone. Needs the newest Tinkjam Sync.",
      "Once your agent's branch can become a pull request, your own agent card shows Open pull request. It runs on your computer, with your sign-in.",
      "When someone's agent has pushed its branch to GitHub, their card shows See changes, which opens the comparison on GitHub. Needs the newest Tinkjam Sync on their computer.",
    ],
  },
  {
    date: "2026-12-02",
    title: "Presenting, lines and agents that ask first",
    items: [
      "Someone following a presentation now sees the slide fill their screen; it makes room only while a poll or the questions are open. The board no longer says someone is presenting after they have left.",
      "An agent on a board now asks before it runs a command on your computer, and changes files without asking. This is how it starts on a new board and when you bring your agent to a board. Your box shows what your agent may do beside its model; click it to change it. Full access is still there, and asks you to confirm. Boards you already have keep the access they had, so check it on your box. Needs the newest Tinkjam Sync.",
      "Settings, Your computers now has a switch for each connected computer: Send connection timings. It says what is sent (how long connections between that computer and Tinkjam take, nothing from your boards or agent conversations) and turning it off applies at once. Needs the newest Tinkjam Sync.",
      "The grey words on a new slide, such as Title and Subtitle, are now true placeholders: double-click one and type, and your words replace it. Empty it and the hint comes back. The slide list shows the hints faintly so you can tell layouts apart; presenting and downloads never show them. Changing a slide's layout keeps a list as a list and shares its points evenly across columns.",
      "If you reload or lose your page while presenting, the board now says You were presenting, with Go on to pick up where you were, with everyone still following, and End to stop. Someone else can present straight away once your page is gone. In the slide editor, Undo and Redo now cover New slide, Duplicate, Delete, moving and pasting slides. Where a slide's Delete is greyed out, it says why.",
      "A new table starts with a header row and striped rows, so it reads as a table. Redo brings back an edit you made on a new slide. Emptying a title you had filled shows its grey hint again. When a presenter reloads or closes their page, the board and everyone following know at once.",
      "When two people type in the same note, nobody's words are lost without their knowing. Everyone sees who is typing in a note. If someone else's text was saved while you typed, a line under the note tells you, keeps what you wrote, and offers Keep mine or Use theirs. This works on boards kept in the cloud.",
      "A line drawn from your agent's box to a section now gives your agent every card in that section, the same as a line drawn from the section to the box. The same goes for a line drawn from the box to a note, a task or a link. A line you drew that way before today still carries nothing: select it and press Flip.",
      "Hold the middle mouse button and drag to move around a board, from anywhere on it.",
      "A section has one more blue dot for drawing a line, above its top edge by the title, so you need not scroll to the middle of a big section's side to find one.",
      "Ask your agent to disconnect notes and it can: an agent can now remove a line between two cards, as well as draw one. It cannot remove a line that goes to someone else's agent. Needs the newest Tinkjam Sync.",
      "Click a long line, or one between big cards, and its Curved, Elbow, Flip and Delete controls open just above where you clicked and stay there as you move the board.",
    ],
  },
  {
    date: "2026-12-01",
    title: "Slides: images, live presenting, downloads and your own look",
    items: [
      "In the slide editor, paste an image, drop a file on the slide, or choose Image, then Choose an image file. Replace with a file swaps an image and keeps its place, size and animations.",
      "Start Present on a deck and the others on the board see who is presenting, with a Follow button. Their slides move with yours, laser pointer included. They can look around and come Back to presenter, send a reaction, or Take over.",
      "Download in the slide editor saves the deck as a PDF or a PowerPoint file. In the PowerPoint file each slide is a picture with your speaker notes.",
      "Choose Ask an agent on a slide, a deck's section or an empty artifact and ask for slides. The reply becomes real slide cards you can edit and present. Nothing is sent until you press Send.",
      "A slide on the board no longer stays blank while its fonts load.",
      "The slide editor has a Back to board button, and the selection bar no longer sits on top of a slide's Edit, Present and Mark up buttons.",
      "In the slide editor, pick a font, press Ctrl+B, Ctrl+I or Ctrl+U while typing, and link words to a web address with Ctrl+K. Tab moves a list item a step in. Double-click a rectangle or ellipse to type in it.",
      "Theme has Customise colours and fonts. Change the deck's colours and its two fonts, and every slide follows. It tells you when text will be hard to read.",
      "With nothing selected, Design has On every slide: slide numbers, a footer and a small logo for the whole deck. Show on this slide leaves them off one slide.",
      "With nothing selected, Design has Change layout. Your words move to the matching parts of the new layout.",
      "The slide editor has Table and Chart. Type in cells, press Tab to move on, and paste cells from a spreadsheet. A chart draws from a small grid of numbers as bars, lines, a pie or a donut, in the deck's colours.",
      "The Slides tool has Import a PowerPoint or PDF, or drop the file on the board. A PowerPoint comes in as slides you can edit, with its notes. PDF pages come in as pictures, with their words in the speaker notes.",
      "On a board saved in Tinkjam, the slide editor has History. It keeps versions of the deck as you work, and you can name one. Open a version to look through it, restore it, or copy it as a new deck.",
      "The slide editor shows who else has the deck open, which slide they are on, what they have selected and when they are typing. Two people changing the same thing both keep their changes.",
      "Copy things between slides, decks and boards. Paste text from other apps, and cells from a spreadsheet become a table. Ctrl+Shift+V pastes plain text. Ctrl+Alt+C and Ctrl+Alt+V copy and paste a look.",
      "Select several slides in the editor with Shift or Ctrl, then move, duplicate, skip, copy or delete them together. All slides shows the whole deck as a grid. Undo brings back a deleted slide.",
      "The Slides tool has six more decks to start from: a pitch deck, a quarterly plan, a project kickoff, a research readout, a team update and a launch plan.",
      "In the slide editor, press Comment or C and click a spot or a thing on the slide. Others can reply and resolve. The Comments tab lists them for the slide and for the whole deck, and each slide shows how many are open.",
      "Tap a slide to move on and swipe to go forward or back. Tap near the bottom edge to show the controls.",
      "Changing a slide's layout puts your title and text into the new layout's parts, and spreads points across columns.",
      "Text you type on several lines keeps its lines when you click away. In a narrower window, the slide editor's tools that do not fit are under More tools. New things land in a clear part of the slide.",
      "Restoring a version in History puts the deck back even when it matches something you made earlier. The slide editor says Saving until your change is kept, and keeps it when you close the tab. Words like Title that you have not typed over show faded in the editor and stay off the slide when you present.",
      "In Present, press D or Pen to draw on the slide with a pen or highlighter. People following see it as you draw. The drawing is gone when you stop presenting.",
      "Add a Poll to a slide in the editor. When you present it live, people following vote and you see the results fill in. They can also ask questions and vote for each other's, and you can show one on screen.",
      "Double-click an image to crop it, and give it a square, rounded or round frame. The Icon tool adds a simple icon in the deck's colours. The Video tool takes a YouTube, Vimeo or Loom link; the video plays when you present.",
      "Images, icons, videos and charts have a Describe field for people who use a screen reader, and a table can have a caption.",
      "When someone restores a version in History, the deck goes back for everyone at once. If you lost a change you were making, Tinkjam tells you who restored.",
      "Shapes has triangles, a star, arrows, a speech bubble and more. Type in any of them. Drop the end of a line on the side of something and it stays attached when that thing moves. Lines can bend or curve.",
      "Drag the round handle above a selection to turn it. Fills and slide backgrounds can fade between colours, and a background can be a picture. View has rulers, guides you drag out, a grid and margins.",
      "When you follow a presentation on a phone, the slide, the poll and the questions each have their own place. A vote shows as sending until it is counted. A video's picture is kept with the board, so opening a board no longer reaches out to the video site.",
      "A gradient made from a theme colour changes with the theme. Undo on the board takes kept poll results back off a slide. A copied poll runs as its own. Your agent can add a poll to a slide.",
      "A poll on the slide you start presenting from is live straight away. The slide editor's top bar keeps the deck's name and its buttons apart at every window width. A gradient ends in one of the theme's colours. Duplicating a slide gives its poll a fresh start, and board zoom passes through the same steps going in and out.",
      "If your connection drops while you present, the presentation waits a minute for you with its votes, questions and drawings. People following stay on your slide and carry on when you are back.",
      "The slide editor saves while you type. If the browser closes before a change is kept, the slide offers it back the next time you open it on that computer.",
      "If a deck is restored while your agent is working on it, the agent's reply is not applied over the restored slides, and you are told.",
      "A board holds 50 people. When it is full, someone new takes the oldest seat that was never used. On the Board paper theme, gradients now follow the theme.",
      "Copy a section and everything in it comes along, with the lines between the cards. Slides and pages copy too, and a deck pastes as a deck. Ctrl+X cuts. What you copy pastes in another browser or on another computer.",
      "Tinkjam now names Claude, Codex, Grok and Gemini as the agents you can bring.",
      "A slide no longer stays blank on the board or black while presenting when its frame was not ready in time.",
      "When an agent works on the board you see its cursor, named like Maya's Claude, move to what it changes. Cards it adds are set down in place, and a slide it rewrites shows what changed. Click its cursor to follow it. The robot button by the zoom controls turns this off.",
      "The slide editor has Interactive: pieces that do something when you present. Drag a dot from one tile to another to connect them, flip a card, compare two pictures, count up to a number, switch tabs, open notes on a picture, or drag pieces into boxes.",
      "In the Animate tab, pick anything on a slide and choose what happens when it is clicked: show or hide something, move it to a place you set, change its colour or words, go to a slide, or open a link.",
      "The slide editor has Ask an agent. Ask about one part of a slide, the slide, a few slides or the whole deck, and press Send. Your agent can add animations, interactive pieces, shapes and lines, and changes only the slides you asked about. If you keep editing a slide while it works, your changes stay. Undo agent's change puts a slide back.",
      "Showing something and then moving it ends in the right place. A thing can act on itself when clicked, and a click can play or pause a video. People who join a presentation late see what you already did on earlier slides. Each interactive piece stays as you left it when you come back to its slide, and is easier to grab on a phone. A piece's picture can come from a file.",
      'Ask an agent box for a deck in plain words, such as "make a 5-slide deck about our launch" or "shorten the title on slide 2". It reads the decks on its board and writes the slides there itself: new decks, new slides, changes to one slide, and a new order. It never removes a slide, and leaves a slide alone if someone changed it since it read it. Agents also know how to make a click play or pause a video, and how to make a number count again each time its slide appears. Needs the newest Tinkjam Sync.',
      "A board holds up to 200 slides, counted apart from its other cards.",
      "In a narrow window the slide editor shows the slide first, with the other slides in a strip above it and the side panel opening over the slide.",
      "A blank deck and a new slide say Title and Subtitle where your words go, in place of sample text. A slide you name keeps that name on the board. Deleting a slide card on the board closes the gap, and Add slide on the board offers the layouts.",
    ],
  },
  {
    date: "2026-11-30",
    title: "Slides",
    items: [
      "Pick the Slides tool to start a deck: a blank one, or a product review or workshop to fill in. Each slide is a tile in a section, and the section is the deck.",
      "Choose Edit on a slide to change it with everyone on the board: retype text, move and resize things, add text, notes, shapes, lines and pictures, and write speaker notes.",
      "New slide adds a slide in the deck's look, and the arrow beside it offers 19 layouts. Theme changes the look of every slide at once.",
      "The Animate tab makes things appear, stand out or leave, on a click or after the one before, and sets how each slide arrives. Smart move carries things with the same name from one slide to the next.",
      "Present shows the deck full window and plays every animation. Press P for your notes, the next step and a timer. Copy link to present opens the deck straight into Present.",
    ],
  },
  {
    date: "2026-11-28",
    title: "Questions stay in view, and Delete sits beside Share",
    items: [
      "On a phone, dragging a note with a finger moves it all the way, and a note you add stays where you tapped.",
      "On a phone, a note you are writing in stays clear of the header, the zoom buttons and the selection bar. A new board no longer opens the keyboard on its title.",
      "The selection bar no longer covers an agent box's prompt or model, and the Latest button sits under a reply.",
      "With the Line tool, press on one card and drag to another to draw a line. Clicking one card and then the other still works.",
      "The line you are drawing shows above the cards, and a selected line's buttons stay clear of it.",
      "Resolving a comment offers Undo, and the Resolved button is clearer.",
      "A card that has every reaction it can hold now says so.",
      "The list for mentioning a teammate shows each person once.",
      "A selected line has a Flip button to turn its arrow round, and stays selected when you click it again.",
      "Move a line's end with the keyboard: Tab to the end's handle, press Enter, then pick a card.",
      "If a line cannot be moved, it stays where it was. A line pinned to someone's agent can only be moved or flipped by them.",
      "Lists, headings and code in an agent's reply show properly on its box.",
      "Select several notes and vote on them from the selection bar.",
      "Deleting a comment asks first.",
      "Coming back to a board that was empty on your first visit now shows what changed.",
      "Sending a prompt while an agent is asking a question no longer hides the question.",
      "Prompts waiting behind an agent's work show on its box as Queued, and a finished box says Done.",
      "The board's main agent box is called Main agent box and uses the same words as every other box.",
      "Delete board and Leave board are buttons beside Share, and each asks first.",
      "A board's address only works for people already on it. Anyone else who opens it is told to ask for an invite link.",
      "On a phone, a board's title has more room and Share keeps its icon.",
      "If you only use boards, the sidebar leaves out Usage and Pull requests until you connect a computer.",
      "When an agent has just worked on a card, the mark says whose agent it was.",
    ],
  },
  {
    date: "2026-11-27",
    title: "Search finds your boards, and clearer access messages",
    items: [
      "An agent box says what its agent is doing in plain words, such as Adding to the board, instead of a tool's code name.",
      "When an agent asks a question, its box shows the question with a button to answer it.",
      "A note waiting for someone to press Send says so and names who, instead of Waiting for approval.",
      "An agent box's Stop button says Stop.",
      "Drag either end of a selected line onto another card to move it there. Lines stay still when a card grows, and a line's toolbar no longer covers its end.",
      "The start page leads with what Tinkjam is, and copying an invite link tells you what to do with it. Getting started ticks the invite step only once the link is really copied.",
      "Press Ctrl+K (Cmd+K) and type a board's name to open it.",
      "If someone removes you from a workspace or a board, the board says you no longer have access, instead of saying it ended.",
      "Your boards and workspaces update without a reload when a teammate adds a board or deletes a workspace.",
      "A box where an agent works is now called an agent box, and the pull request tool is GitHub pull request.",
      "On a phone or tablet: bigger buttons that stay that size when you zoom out, a board that opens fitted to its cards, Share and who is here in the header, and a zoom bar that stays on screen. On a tablet the sidebar folds while a board is open.",
      "Agent boxes use the same text size as notes, and a long reply scrolls inside its box. Menus, the selection bar and toolbar icons are easier to read.",
      "Drag on empty space to select cards. Hold Space or use the hand tool to move around the board.",
      "Grouping cards in a section lets you name it straight away. Undo takes back a card you just moved with the arrow keys.",
      "In Plan and List, Enter opens a task and Clear filters brings every task back.",
      "An artifact you write by hand has Save and Cancel buttons.",
      "The sign-in page shows the password rule before you type, explains the wait while it checks your connection, and offers Try again if it cannot load.",
      "A board opens with less to download.",
      "Typing in a note and dragging a card stay smooth on a board full of cards.",
      "With a screen reader, cards, sections, tasks and their buttons say what they are and what they act on.",
      "Shift-clicking empty space on the board keeps your selection.",
      "When something cannot be done, Tinkjam says what happened and what to do next, in plain words.",
      "Tab to an artifact or embedded page and press Enter to use it.",
      "A change you make just before closing or reloading the page is still saved, even on a slow connection. Tinkjam asks first if one has not reached the board yet.",
      "Undo and redo straight after typing in a new note keep the note.",
      "A board made from a template is named after it and opens with every card in view.",
      "Template boards open clear of Getting started, and on a phone they open on their first section. The start page has a More templates link.",
      "Tasks added in Plan no longer land on top of others, and comment pins sit beside a note's text.",
      "Tab moves the board to the card you reach, and a note shows when it has keyboard focus.",
    ],
  },
  {
    date: "2026-11-26",
    title: "Faster boards, and phones that work properly",
    items: [
      "Tinkjam and its boards open faster, most of all on a phone. Zooming and pinching a board is smoother.",
      "Boards open reliably on iPhone and iPad.",
      "If a change cannot be saved, Tinkjam keeps trying and says so, and asks before you close the tab. When the connection drops, the board says it is reconnecting.",
      "On a phone: bigger buttons and links, fields stay above the keyboard, long menus scroll, and an embedded video or Figma file loads when you tap it.",
      "Draw lines and add comments with the keyboard: pick the Line or Comment tool, then press Enter on a card.",
      "A link that leads nowhere says This page does not exist, with a way back to your boards.",
    ],
  },
  {
    date: "2026-11-20",
    title: "A new look, sign-in and Download page",
    items: [
      "Tinkjam has a new look in light and dark: cobalt blue, new headings, and new Settings, Share and Bring my agent screens. Pick a theme in Settings under Appearance, or make your own.",
      "Signing in has its own page, and Connect a computer walks you through getting Tinkjam Sync and approving the computer.",
      "tinkjam.com/download has Tinkjam Sync for Mac, Windows and Linux in one place.",
    ],
  },
  {
    date: "2026-11-19",
    title: "Agents that tidy up, and notes that say when they are done",
    items: [
      "Ask your agent to arrange the board: put notes in a grid inside a section, place one card beside another, tidy or rename a section. What it moves carries its name, and one Undo takes it all back.",
      "A note connected to an agent says where it stands: To send, With the agent, then Done by agent once the agent's reply is in. Not fixed, send again puts it back in the next prompt.",
      "An agent's prompt counts its notes, and Remove done notes clears the finished ones.",
    ],
  },
  {
    date: "2026-11-19",
    title: "Artifacts you can compare, mark up and browse",
    items: [
      "Connect an artifact to an empty artifact card and the second card shows the same page live, at its own size: one wide, one phone-narrow. Keep this version turns it into its own copy, so you can keep an old version beside the new one.",
      "Mark up, on an artifact showing a page: click a part of the page, say what should change, and it becomes a numbered note your agent reads with the exact spot, the next time you send it a prompt.",
      "Click an artifact before it scrolls, so the wheel pans the board until you mean to use the page. Press Esc to give the board back.",
      "Pages have a Refresh button, and a box with several artifacts says which one its next reply goes into.",
      "Right-click a link in an artifact's page to open it beside the artifact: another site as a card showing its page, a spot further down as a second view scrolled there, and a page that is not made yet as an empty artifact for your agent to write.",
    ],
  },
  {
    date: "2026-11-19",
    title: "Lines, sections and sizes",
    items: [
      "Lines between cards take one clean turn, and each line can be switched to Elbow: straight segments that go around other cards. Select a line to choose.",
      "Sections move by their title or their edges and take their cards along. Deleting one asks whether to keep the cards on it. They have a larger heading and a Background colour.",
      "Resize any card from any edge, not only the corners. Sections and other cards can be made far larger than before.",
    ],
  },
  {
    date: "2026-11-19",
    title: "Links, the sidebar and text size",
    items: [
      "Show page here, on a link card, shows any site's page in the card. Some sites do not allow this, and the card says so. Each person chooses to load it.",
      "Hover a board in the sidebar and open its arrow to see its artifacts, agents and sections. Click one to go straight to it.",
      "Text size, in Settings under Appearance: Small, Medium or Large.",
      "With more than one computer connected, an agent's prompt says which computer it runs on, and you can pick another for a new agent.",
    ],
  },
  {
    date: "2026-11-19",
    title: "A simpler start",
    items: [
      "Starting a board is one screen and one click, with no account. Tinkjam asks your name once.",
      "Signing in happens over the page you are on, and a new board has a short Getting started guide.",
      "An invite names the board and who made it before you join. Board addresses are short, and a board fits a phone.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Simple and Advanced",
    items: [
      "Tinkjam starts Simple: boards, your tasks, sharing and settings, in plain words.",
      "Advanced adds tools for developers beside your boards: chats, projects and code changes. Switch to it from the menu with your name or from Settings, and switch back the same way.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Mentions, an inbox, and My tasks",
    items: [
      "Type @ in a note, a task or a comment to name someone. They hear about it in their inbox, behind the bell at the top of your boards.",
      "The inbox also tells you when someone gives you a task, or replies to a comment you started. Open an item to go straight to that card.",
      "My tasks lists every task given to you, across all your boards and workspaces.",
      "Looking at a board you can only view? Ask for edit access from the top of the board. Whoever made it answers from their inbox, and the board opens for you to edit.",
    ],
  },
  {
    date: "2026-11-17",
    title: "View-only links, a command menu, and export",
    items: [
      "Every board has two links in Share: Can edit and Can view. People with the view link see the board live but cannot change it, and the board's maker can move anyone between the two.",
      "Press Ctrl+K (Cmd+K) for the command menu: add notes, tasks and sections, zoom, rename, share and more without hunting for a button. Keyboard shortcuts lists the rest.",
      "Copy a board, or its Plan, as Markdown, or download the board as a picture (PNG).",
      "Your agent can now plan on the board: ask it to sort the Plan, add tasks or move them along. What it changes carries its name, and one Undo takes it all back.",
      "The welcome screen opens a sample board you can look around before you make your own.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Bring documents in with your agent",
    items: [
      "Paste or drop a link on a board and it becomes a card: Figma, Google Docs, Sheets and Slides, YouTube, Loom and Vimeo show live, and other links show their title and icon.",
      "Bring in with my agent, on a link card, asks your own agent to read it and leave a copy on the board that everyone can read. Draw a line from it to an agent box and that agent reads it too.",
      "Nothing is fetched until you press Send, and only your own agent does the reading.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Workspaces and Tinkjam Sync",
    items: [
      "Make a workspace for your team, invite people with a link, and every board in it is shared with every member.",
      "Tinkjam Sync connects your computer, so the agents on it, such as Claude Code or Codex, can work on your boards. Choose Connect a computer in the sidebar or in Settings.",
      "Bring my agent lists your computers and adds your agent's box to the board.",
    ],
  },
  {
    date: "2026-11-17",
    title: "The Plan",
    items: [
      "Every board has a Plan: its tasks as columns for To do, In progress and Done, or as a list. Ticking a task on the board and moving it in the Plan are the same thing.",
      "Give tasks a priority and a due date, filter and sort them, and select several to move at once.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Accounts",
    items: [
      "Sign in and your boards follow you to every device, under one name. Your account is in the menu with your name.",
      "A board can be named, deleted or left from the home page, and sharing is one Share button.",
    ],
  },
  {
    date: "2026-11-16",
    title: "Boards in the cloud",
    items: [
      "Boards live in the cloud, so they open and can be shared while every computer is off.",
      "Everyone on a board can add notes, tasks, sections, lines, votes and comments, and rename it.",
      "The person who made a board can remove someone or delete the board for everyone. Leave board takes it off your list.",
    ],
  },
];

const SEEN_KEY = "t-code:whats-new-seen";
const SeenSchema = Schema.NullOr(Schema.String);
// The count makes a second entry on the same day show as unread too.
const LATEST = `${WHATS_NEW[0]?.date ?? ""}#${String(WHATS_NEW.length).padStart(4, "0")}`;

/** Whether this browser has entries it has not seen yet, and a way to mark them seen. */
export function useWhatsNewSeen() {
  const [seen, setSeen] = useLocalStorage(SEEN_KEY, null, SeenSchema);
  return {
    unseen: seen === null || seen < LATEST,
    markSeen: () => {
      if (seen !== LATEST) setSeen(LATEST);
    },
  };
}
