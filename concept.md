## Kids Reward & Adventure System — Product Spec

## 1. Core Concept

The system connects real-life actions with two separate outcomes:

- **Real-world rewards**
- **In-game world growth**

These two systems never compete with each other.

- Real rewards come from **tickets**.
- Game progress comes from **achievements**.

This separation keeps the system clear and prevents children from feeling like they must sacrifice game progress for real-life rewards.

---

## 2. Core Loops

### Real-Life Reward Loop

Real-life actions generate points.

- Points accumulate and are spent to purchase tickets.
- Purchasing a ticket is the system record that the real-life privilege or reward was chosen.

Flow: Actions → Points → Ticket Purchase / Real Reward Logged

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
- Accumulate until they can be spent on a **ticket**.

Example purchase:

- 100 points → Dessert ticket purchased

Points are spent to purchase tickets. The ticket is the reward artifact and the system's record of that purchase.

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

Real-Life Loop: Actions → Points → Ticket Purchase / Real Reward Logged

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
- A separate **Configure** entry opens the deeper setup panels.

### Configuration structure

The parent-facing configuration should be organized around **four core panels**, plus **two deeper personalization panels**.

The core four panels are:

1. Action List
2. Points
3. Tickets
4. Quests

The deeper panels are:

5. AI Personalization
6. World Personalization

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

- Use *Quest* as the primary term.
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
- If parents have not configured enough special quests, the system should encourage this and may provide default/auto-generated quests as fallback content.

### Action history (Technical)

- When an action is completed and committed, it writes to an **append-only action log**.
- The log stores a *snapshot* of the action at the time it was performed (name, point type, points, etc.), not a live reference.
- This prevents edits/deletions in the current action list from breaking historical records.
- If a parent logged an action by mistake, the original log entry should not be edited in place; the system should record a correction/void event instead.
- Parent UX can still feel simple: “undo” or “mark as mistake” should be supported, but under the hood this should preserve history rather than rewriting it.

### Quest system (Design + Technical)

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
    - Healthy eating → *Dessert points*
    - Practice / game-related goals → *Game points*

### Category constraints

- Actions award a specific point type.
- Tickets are purchased using their matching point type (or a clearly-defined mapping).

---

## 13. Kid-Facing AI Character (Design)

### Character role

- The child interacts with a single primary character that narrates progress and reacts to real-life actions.
- Tone goal: funny, personal, engaging (more like a companion than a scoreboard).
- In multi-child families, the system can also support shared dialogue or celebration moments around co-quests and teamwork.

### Contextual greetings & reactions

- The character can reference recently logged actions (e.g., “You ate broccoli today… wow.”) to make the system feel alive.

---

## 14. Game World Structure & Navigation (Design)

- Start small (one room/house) and expand outward as achievements are earned.
- The default model should support:
    - a personal world per child as the main place for that child’s progress
    - a shared family world where siblings can meet, collaborate, and unlock things together
- World expansion can use themed areas (example set): backyard, playground, carnival, space, moon, Mars, magical city, floating cloud city. Order can be flexible or chosen by the child.
- Navigation: a pannable map with selectable world areas.
- In multi-child families, navigation should make the distinction clear between personal spaces and shared spaces.
- Keep updates additive: new worlds/areas can be introduced via content updates.

---

## 15. Technical Architecture (Technical)

### Data model (conceptual)

- Everything parents configure can be stored as structured config data (e.g., JSON) including:
    - actions, action/ticket categories, point types, ticket catalog, prices, optional rate limits, quests, achievement definitions, quest queue rules, AI personalization inputs, world personalization inputs/assets, child scopes, and shared-world/co-op quest settings.

### Sync & persistence

- Parent action logs + config should sync through a backend so parent and child apps stay consistent.
- In multi-child families, the backend must preserve clear per-child attribution while also supporting shared family progression.

### Mini-games

- Some mini-games may run in a separate web view (e.g., Phaser) and integrate back into the main app state.

### Architecture principles

- Modular/composable system with clear separation of concerns:
    - Core engine (rules + progression)
    - Content/config layer (parent-driven)
    - Kid UI layer (world + character)
    - Optional mini-game layer

---

## 16. AI Configuration Assistant (Technical)

- Parents can describe goals in natural language (e.g., “encourage vegetables and brushing teeth”).
- An AI assistant proposes a full configuration:
    - action list + point values + point types
    - ticket list + prices
    - quests/achievements + queue settings
- Parent remains in control: everything can be manually edited after the AI proposal.
