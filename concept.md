## Kids Reward & Adventure System — Product Spec

Current asset-storage note: older references in this document to Cloudflare R2 or CDN-hosted game-world assets are obsolete for the current repo. The implemented path is Unity-authored world assets, local `packages/game-world-content/assets-source` validation during compile, and Convex storage for user-uploaded images.

## 1. Core Concept

The system connects real-life actions with two separate outcomes:

- **Real-world rewards**
- **In-game world growth**

These two systems never compete with each other.

- Real rewards come from **tickets**.
- Game progress comes from **achievements**.

This separation keeps the system clear and prevents children from feeling like they must sacrifice game progress for real-life rewards.

---

## 1.1 Family and Account Model

- The main account identity is the parent's existing Confusion Lab account.
- Parents sign in with their own accounts.
- A family is the core sandbox/tenancy boundary for the product.
- A family starts with one initial parent owner.
- Additional parents can join the same family by invite link or invite email.
- A family can have multiple children / siblings.
- Children do not create standalone accounts in v1.
- Child access happens from a parent-authenticated session by selecting a child profile and launching the child app.
- Exiting the child app or switching children should remain parent-controlled and require a parent PIN when appropriate.

---

## 2. Core Loops

### Real-Life Reward Loop

Real-life actions generate points.

- Points accumulate.
- The child can request a ticket.
- The parent approves the request.
- Once approved, points are spent and the ticket purchase becomes the system record that the real-life privilege or reward was chosen.

Flow: Actions → Points → Ticket Request → Parent Approval → Ticket Purchase / Real Reward Logged

Example rewards:

- Dessert ticket
- Stay up 30 minutes later ticket
- Choose dinner ticket
- Choose family movie ticket
- Playground trip ticket

Tickets represent **real privileges or experiences**, not virtual items or inventory that is held and later spent.

### Game World Progression Loop

Separate from tickets, the game world expands through achievements earned by completing challenges.

Flow: Challenges → Achievements → World Expansion

Achievements unlock permanent additions to the game world.

Example unlocks:

- Build a new room
- Unlock a playground
- Discover a new area
- Add new characters
- Expand a house or town

These unlocks are permanent and cannot be purchased with points or tickets.

---

## 3. Actions

Actions are real-life behaviors parents want to encourage.

Examples:

- Brush teeth
- Clean room
- Read a book
- Help cook
- Help sibling
- Practice instrument
- Do homework

Each action awards a configurable number of **points**.

---

## 4. Points

Points represent effort and consistency.

- Earned from normal actions.
- Accumulate over time.
- Accumulate until they can be spent on an approved **ticket purchase**.

Example purchase:

- 100 points → Dessert ticket purchased

Points are spent when a ticket request is approved. The ticket purchase is the reward artifact and the system's record of that purchase.

---

## 5. Tickets

Tickets represent purchased real-world rewards.

Examples:

- Dessert ticket
- Stay up 30 minutes later
- Choose the movie tonight
- Choose dinner
- Family game night choice

Parents define the list of available tickets.

A ticket is not stored as owned currency after purchase. Once purchased, it is the logged record of that real-world reward event.
On the child side, tickets should generally be requested first and parent-approved before the purchase is finalized.

---

## 6. Challenges

Challenges are special goals that unlock in-game content.

Unlike normal actions, challenges are **limited and unique**.

Examples:

- Earn 100 points in the Kindness category
- Brush teeth every day for 7 days
- Read for 5 days this week
- Help cook dinner 3 times

Challenges should feel like **quests or missions**.

---

## 7. Achievements

Completing a challenge grants an achievement.

Achievements unlock permanent elements inside the game world.

Examples:

- Treehouse unlocked
- New playground built
- Secret cave discovered
- Garden added to the house

Achievements are **never spent or removed**. They represent long-term progress.

---

## 8. World Expansion

The game contains a persistent world that grows as achievements are earned.

Examples of expansions:

- New rooms in a house
- Outdoor areas
- Playgrounds
- Parks
- Characters
- Interactive objects

Each expansion is tied to a specific achievement.

The world becomes a visual representation of the child’s progress.

---

## 9. Design Principles

### Clear Separation

Real rewards and game progress must remain separate.

- Tickets → real life
- Achievements → game world

### Permanent Progress

Game world growth is permanent and cannot be traded or lost.

### Novelty Over Repetition

Challenges should feel special and varied rather than repetitive chores.

### Visual Progress

The expanding world should visually represent the child’s growth and accomplishments.

---

## 10. System Summary

Real-Life Loop: Actions → Points → Ticket Request → Parent Approval → Ticket Purchase / Real Reward Logged

Game Loop: Challenges → Achievements → World Expansion

The child experiences two motivations simultaneously:

- **Real-world privileges**
- **Building and exploring their own game world**

---

## 11. Parent App (Design)

### Parent dashboard

When parents open the app, the first thing they should see is a very clear, very fast **quick add** surface for logging actions.

- The dashboard should primarily optimize for logging real-life actions quickly.
- Common actions should be tappable/clickable directly from the dashboard.
- In multi-child families, the dashboard must make it explicit who the action is for: one child, multiple selected children, or all children.
- While logging actions, parents should also be able to add free-form notes for the child-facing character, such as shout-outs, encouragement, or special context about what the child did.
- A separate **Configure** entry opens the deeper setup panels.
- Parents should be able to use this dashboard both on web and on native mobile.
- Web is primarily the parent dashboard/admin surface in v1.

### Configuration structure

The parent-facing configuration should be organized around **four core panels**, plus **one deeper personalization panel**.

The core four panels are:

1. Action List
2. Points
3. Tickets
4. Quests

The deeper panel is:

5. AI Personalization

### 1) Action List

- This is the full list of real-life actions that can earn points.
- Actions should be easy to add, edit, remove, search, and reorder.
- Actions should be easy to organize into categories and optional subcategories.
- Each action defines:
  - name
  - point amount
  - point type
  - optional category/subcategory
  - optional frequency/rate-limit rules
- Rate limits are optional but important for certain actions.
- Example: “Brush teeth” may only be loggable once per day to prevent farming.
- Support both:
  - very specific actions (the main steering mechanism)
  - broader umbrella actions for convenience

### 2) Points

- This panel defines what point types exist.
- It should be extremely simple.
- Parents can create, rename, delete, and understand the available point types quickly.
- Actions map into a specific point type.
- Point types keep reward economies separate so one easy behavior cannot dominate everything.

### 3) Tickets

- This panel defines the real-world privileges/rewards that can be purchased with points.
- Tickets should be easy to add, edit, remove, search, and reorder.
- Tickets should also support categories and optional subcategories.
- Each ticket defines:
  - name
  - point type used to purchase it
  - point price
  - optional category/subcategory
  - optional frequency/rate-limit rules
- Rate limits are optional here too.
- Example: some tickets may only be purchasable once per day, once per week, or within another parent-defined limit.

### 4) Quests

- Use _Quest_ as the primary term.
- Quests are special parent-configured challenges that should feel more prominent and meaningful than normal actions.
- A quest is still conceptually: challenge definition + achievement/unlock result.
- The quest system should remain highly configurable and modular over time.
- Parents define the condition/rule for the quest using templates such as:
  - do Action X, N times
  - earn N points of Point Type Y
  - do Action X for N days in a row
  - complete something within a specific time window (e.g. during March)
- Parents must also define the **size/significance** of the quest.
- That size determines what scale of game-world unlock will be assigned.
- Quests should support both:
  - individual quests for one child
  - co-quests/shared quests for multiple children that encourage teamwork
- By default, newly created quests should be auto-added into the queue.
- Parents can manually move quests up, bring a relevant quest forward, or reorder the queue when needed.
- A quest should begin counting only once it becomes active/announced.
- When a quest starts, the child experience should clearly present that as a new quest announcement/start moment.
- If parents have not configured enough special quests, the system should encourage this and may provide default/auto-generated quests as fallback content.

### History and corrections

- The product should preserve meaningful history even if parents later edit or remove actions from the current action list.
- Parents should be able to undo or correct mistakes without breaking the child’s historical progress view.

### Quest system

#### We design the game rewards, parents design the conditions

- Parents shouldn’t have to design the virtual world.
- The product owns a large library of pre-authored unlock rewards (hundreds/thousands).

#### Quest as “Lego blocks”

- Parents assemble quests by choosing a condition template + parameters, for example:
  - “Do Action X, N times” (e.g., Eat broccoli 10 times)
  - “Earn N points of Point Type Y”
  - “Streak: do Action X for N days in a row”
  - Optional: time-boxed quests (this week / by a date) to increase urgency/novelty

#### Scale → auto-paired unlock reward

- Parents label each quest as Small / Medium / Large.
- The system auto-selects an appropriately weighted game unlock from the reward library.

#### Quest queue

- Show ~5 active quests at a time (kid can track what’s currently relevant).
- Parents manage a queue/backlog of quests that can rotate in/out.
- In multi-child families, quest queues should support both per-child quest slots and shared family/co-op quest slots.

### Reward catalog

- Parents create “tickets” (real-world privileges) and set a **point → ticket price** per ticket.
- Tickets can be scoped to a point type (e.g., dessert tickets cost dessert points).

### 5) AI Personalization

- This is a deeper panel for configuring how the AI should present itself.
- Parents can provide lightweight context and prompts about:
  - tone
  - birthdays
  - favorite things
  - close friends
  - inside jokes
  - communication style
- The goal is to make kid-facing dialogue and presentation feel more personal.
- This panel is not the core dashboard flow, but it should be available as a deeper layer of setup.

### 6) World Personalization

- This is another deeper panel for configuring parts of the game world itself.
- Parents can provide preferences for specific themed areas or objects, such as:
  - carnival prizes
  - playground items
  - kitchen objects
  - space themes
  - imaginary/fantasy world elements
- This input can include both text and images.
- The game will use this data to personalize how the world is rendered and themed.
- This is also where richer visual customization inputs can live over time.

---

## 12. Point Types / Categories (Design)

### Why multiple point types

- Use multiple point types to **isolate behavior categories** and avoid a single “easy” behavior becoming the child’s main strategy for earning everything.
- Example:
  - Healthy eating → _Dessert points_
  - Practice / game-related goals → _Game points_

### Category constraints

- Actions award a specific point type.
- Tickets are purchased using their matching point type (or a clearly-defined mapping).

---

## 13. Child App + AI Character (Design)

### Child opening flow

- When the child opens the app, it should go directly into the main game world.
- The world is the main surface, not a menu-first experience.
- The child should enter through a parent-authenticated session with a selected child profile.
- Kid mode should feel like a dedicated surface after handoff, not like the child is browsing the parent UI.
- The primary character should greet the child immediately and frame the current moment.
- The character should congratulate the child on recent actions, point gains, quest progress, and achievements in a fun and personal way.

### Character generation model

- The character dialogue should not be generated fully from scratch each time.
- We should maintain a carefully authored base script structure that rotates across the year.
- Conceptually, this should work like a 365-day script cycle so each day feels intentionally designed.
- This allows us to support:
  - holidays and seasonal events
  - birthdays
  - anniversaries and milestones
  - early onboarding moments
- The LLM should personalize the authored script using context rather than inventing the entire experience from scratch.
- The runtime should use a hybrid model:
  - some lines are fully authored and selected from literal variants
  - some lines are authored templates with variable substitution
  - some lines are live scripted facts assembled without an LLM
  - some small bounded blocks can be assembled through the LLM
- The generated character output should usually be prepared ahead of time rather than generated only at open-time.
- Default generation model:
  - prepare a daily greeting/message pack ahead of time
  - refresh that pack when important new events happen
  - store the prepared result for the child app to fetch quickly
- Important refresh events can include:
  - parent notes
  - quest completions
  - achievements / unlocks
  - ticket approvals
  - meaningful streaks or milestones
- Normal action logging does not need to trigger LLM regeneration by default.
- Recent action counts and similar facts can be shown through live scripted blocks without using the LLM.
- If several high-signal events happen close together, the system should briefly debounce only the message-preparation work and then regenerate one updated message pack.
- If no prepared message is available, the system should fall back to a more generic authored script variant.

### Character context inputs

The character should be able to incorporate:

- recently completed actions
- points earned
- quest completions
- achievements/unlocks
- parent free-form notes and shout-outs
- AI personalization context
- parent-defined special days
- birthdays and milestone/anniversary context

Parent notes should always be treated as character-facing context in v1.

### Repeat use / re-open behavior

- The ideal usage pattern is roughly once per day, but the experience should not hard-lock to once daily.
- If the child reloads or reopens the app, the character can speak again, but should be contextually aware that this may be a repeat visit rather than the first greeting of the day.
- Parents do not edit generated character lines in v1.
- Parent notes can be passed verbatim as contextual input in v1.

### Child UI structure

- The world remains the main view.
- There should be a single simple button or entry point that opens the main UI overlay.
- The child-facing UI should stay minimal and consist of **three core panels**.

### 1) Points panel

- Shows recent actions completed.
- Shows points earned.
- Shows current point balances, ideally with friendly point badges or icons.

### 2) Quests panel

- Shows active special quests/challenges.
- About five visible at a time is the target feel.
- Hard maximum should be 10.
- A healthy composition is something like:
  - one big quest
  - two medium quests
  - a few small quests

### 3) Tickets panel

- Shows the available tickets the child can request.
- When the child taps a ticket, it should create a request for the parent rather than instantly completing the purchase.
- The parent must approve the request.
- Once approved:
  - the points are spent
  - the ticket purchase is logged
  - the child gets celebratory ticket animation/feedback
- Tickets are not stored as inventory afterward.
- Both parent and child should be able to see the historical log of ticket uses/purchases.

### Character role

- The child interacts with a single primary character that narrates progress and reacts to real-life actions.
- Tone goal: funny, personal, engaging (more like a companion than a scoreboard).
- Achievements and unlock moments should be presented through the character plus visual overlays/badges, not just plain utilitarian UI.
- In multi-child families, the system can also support shared dialogue or celebration moments around co-quests and teamwork.

---

## 14. Game World Structure & Navigation (Design)

- Start small (one room/house) and expand outward as achievements are earned.
- The default model should support:
  - a personal world per child as the main place for that child’s progress
  - a shared family world where siblings can meet, collaborate, and unlock things together
- The world should feel like a simple 2D / 2.5D space that the child can pan around and interact with.
- A `map` contains multiple `game worlds`.
- A `game world` is the main free-movement area the child can explore without a reload.
- Moving from one `game world` to another can go through the map and reload.
- World expansion can use themed areas (example set): backyard, playground, carnival, space, moon, Mars, magical city, floating cloud city. Order can be flexible or chosen by the child.
- Navigation: use a map with selectable world areas.
- The world does not need to be one perfectly continuous space; map-based navigation between isolated regions is acceptable and likely preferable as the world grows.
- In multi-child families, navigation should make the distinction clear between personal spaces and shared spaces.
- Unlocks should appear as new decorations, structures, characters, interactable objects, or world elements.
- Some interactive world objects can launch isolated mini-games in a dedicated full-screen game view.
- Keep updates additive: new worlds/areas can be introduced via content updates.
- World content should be modular and data-driven so new areas, objects, mini-games, and world updates can be added over time.

### World object model

- World objects should be reusable and composable rather than deeply inheritance-based.
- A reusable object should behave more like a prefab/component bundle than a one-off hardcoded screen element.
- Simple objects can just be static art or lightweight animation.
- More expressive objects can use Rive where it meaningfully improves motion or interactivity.
- Rive should be optional per object, not a requirement for all interactable objects.
- Basic object logic should support examples like:
  - opening and closing a door
  - turning lights on and off
  - moving an object from one place to another
  - using one object to unlock another

### Internal world authoring editor

- V1 should include an internal localhost authoring editor for building the world.
- This editor can live as a separate project/app inside the monorepo.
- The editor should let us:
  - create and organize maps and game worlds
  - place static world geometry and decorations
  - place reusable interactive objects
  - assign object configuration and simple logic
  - preview parent-configurable parameters
  - author the character script/message packs
  - save the authored result back into the repo in a clear and deterministic structure
- Product-authored world structure and logic should be stored in the repo.
- Personalized family-specific world data should remain in Convex.
- Heavy media assets should live in local project assets during authoring and be published to Cloudflare R2 for runtime delivery.

### Character script authoring

- The internal editor should also support authoring the character’s message/script content.
- Script content should support:
  - literal written lines with variant selection
  - weighted random choices
  - authored templates with variable substitution
  - live scripted data blocks
  - tightly bounded LLM-assisted blocks
- A message/script pack should be assembled from ordered blocks rather than requiring one giant monolithic generated script.
- V1 uses one primary character, but the content model should support multiple characters in the future.

### Parent-configurable world parameters

- The authoring system should allow specific parts of a world/object to be marked as configurable.
- These configurable parameters can later be surfaced to parents where appropriate.
- Examples:
  - theme choice for a room or object set
  - preferred decoration set
  - nameplate text
  - selected image/media attachment for a configurable frame or board

---

## 15. Implementation Note

- `concept.md` is the product and user-flow document.
- `spec.md` contains the implementation architecture, data model, event model, AI-system boundaries, and other engineering details.
