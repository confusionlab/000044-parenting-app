Store Unity-authored child scenes here.

The iOS export pipeline will ensure the bootstrap scene exists and contains the runtime bridge components.

Current scene roles:

- `Bootstrap.unity`
  - persistent runtime bridge/bootstrap scene
- `Beach.unity`
  - default mini-game hub scene
- `BirdFlight.unity`
  - level-authored flying mini game demo
- `SandCastleBuilder.unity`
  - persistent builder-toy mini game demo
- `ToyBoxDemo.unity`
  - older sandbox world scene kept for reference and continued iteration
