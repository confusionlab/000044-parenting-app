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

- Points accumulate and convert into tickets.
- Tickets are redeemed for real-life privileges or rewards.

Flow: Actions → Points → Tickets → Real Rewards

Example rewards:

- Dessert ticket
- Stay up 30 minutes later ticket
- Choose dinner ticket
- Choose family movie ticket
- Playground trip ticket

Tickets represent **real privileges or experiences**, not virtual items.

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
- Automatically convert into **tickets** when thresholds are reached.

Example conversion:

- 100 points → 1 ticket

Points are never spent directly on rewards; they only act as a **progress measure toward tickets**.

---

## 5. Tickets

Tickets represent redeemable real-world rewards.

Examples:

- Dessert ticket
- Stay up 30 minutes later
- Choose the movie tonight
- Choose dinner
- Family game night choice

Parents define the list of available tickets.

Tickets are **spent when redeemed**.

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

Real-Life Loop: Actions → Points → Tickets → Real Rewards

Game Loop: Challenges → Achievements → World Expansion

The child experiences two motivations simultaneously:

- **Real-world privileges**
- **Building and exploring their own game world**

---

## 11. Parent App (Design)

### Parent dashboard

- Define and manage **Actions**, **Point types**, **Ticket rewards**, and **Quests**.
- Log/approve a child’s completed actions (manual, quick-add UI).
- Keep kid-facing experience simple; complexity stays in parent controls.

### How parents define the 4 primitives

#### 1) Actions

- An action is a parent-defined, concrete behavior + point payout (e.g., “Eat broccoli”, “Eat avocado”, “Brush teeth”).
- Actions must be *trivial* to add, remove, and edit (fast UX), because specificity is what makes behavior-shaping practical.
- Support both:
    - very specific actions (the main steering mechanism)
    - optional broader/umbrella actions (e.g., “Eat healthy food”) for convenience

#### 2) Point types (categories)

- Point types are parent-defined categories (e.g., Dessert points, Game points, Reading points).
- They must be easy to create/rename/delete.
- Actions award a specific point type; this keeps categories isolated and prevents “one easy action” from becoming a universal farming strategy.

#### 3) Ticket rewards

- Ticket rewards are parent-defined real-world privileges/experiences.
- Parents set a cost (in a chosen point type), and tickets are redeemable/spendable.
- Ticket catalog should be as easy to manage as actions (add/remove/edit quickly).

#### 4) Quests (challenges + achievements)

- Use *Quest* as the primary term.
- A quest is a one-time, novel, steerable “special challenge” that unlocks a game-world reward.
- Conceptually: quest = challenge definition + achievement/unlock result (not separate systems).

### Action history (Technical)

- When an action is completed and committed, it writes to an **immutable action log**.
- The log stores a *snapshot* of the action at the time it was performed (name, point type, points, etc.), not a live reference.
- This prevents edits/deletions in the current action list from breaking historical records.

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

### Reward catalog

- Parents create “tickets” (real-world privileges) and set a **point → ticket price** per ticket.
- Tickets can be scoped to a point type (e.g., dessert tickets cost dessert points).

### Personalization inputs (for AI)

- Parents can provide lightweight context/preferences (e.g., favorite animals, inside jokes) to shape tone and references in kid-facing dialogue.
- The game will also surface customizable elements to the parents (like carnival items etc.). We can also use image generation for these to help parents.

---

## 12. Point Types / Categories (Design)

### Why multiple point types

- Use multiple point types to **isolate behavior categories** and avoid a single “easy” behavior becoming the child’s main strategy for earning everything.
- Example:
    - Healthy eating → *Dessert points*
    - Practice / game-related goals → *Game points*

### Category constraints

- Actions award a specific point type.
- Tickets are redeemed using their matching point type (or a clearly-defined mapping).

---

## 13. Kid-Facing AI Character (Design)

### Character role

- The child interacts with a single primary character that narrates progress and reacts to real-life actions.
- Tone goal: funny, personal, engaging (more like a companion than a scoreboard).

### Contextual greetings & reactions

- The character can reference recently logged actions (e.g., “You ate broccoli today… wow.”) to make the system feel alive.

---

## 14. Game World Structure & Navigation (Design)

- Start small (one room/house) and expand outward as achievements are earned.
- World expansion can use themed areas (example set): backyard, playground, carnival, space, moon, Mars, magical city, floating cloud city. Order can be flexible or chosen by the child.
- Navigation: a pannable map with selectable world areas.
- Keep updates additive: new worlds/areas can be introduced via content updates.

---

## 15. Technical Architecture (Technical)

### Data model (conceptual)

- Everything parents configure can be stored as structured config data (e.g., JSON) including:
    - actions, point types, ticket catalog, prices, quests, achievement definitions, quest queue rules.

### Sync & persistence

- Parent action logs + config should sync through a backend so parent and child apps stay consistent.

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
