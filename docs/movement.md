# Walking through H206

The collision surface under a flight is still one smooth ramp. [The walker](../src/navigation.js) decides where you can go. [The gait](../src/gait.js) decides where your head is while you get there.

## Stairs

Every offset on a stair is a function of position, never of time. Each foot belongs to one tread. Going up, your weight settles over the planted foot and then the leg lifts it. Going down, you are let down early and caught softly. Stopping halfway, backing down a step or meeting a wall needs no special case, because the curve only advances when you do.

- Seven rises take 2.73 s up and 2.50 s down at walking pace. The phone walk takes about 2.4 s on the first flight and 3.2 s on the second. The earlier glide took 1.12 s.
- Speed eases over the last two steps before a stair and picks up again on the landing.
- The view stays level. Mouse look is applied directly, without smoothing.
- With **Reduce motion** set in macOS, the head follows the plain slope and the sofa transition is a cut.

## Your body

[The visitor's motion](../src/people/motion/visitor.js) follows the walker and the camera and never pushes back. The eyes sit at the camera, the feet stand on the floor, and the rest of the body is whatever joins the two like a person would. That is why it fits every character without new clips. Your eye height follows the character, between 1.42 and 1.78 m. Saved views never show the body and never move.

- **Walking.** Captured clips give the carriage of the back, arms and hips. [The feet](../src/people/motion/feet.js) are placed separately: a foot that is down does not move until it lifts. The step count is the walker's own, so starts, stops, reversals and stairs need no blending rules. Each foot takes its own tread.
- **Standing.** The weight rests on the right leg. The left foot stands a little ahead and turned out, its knee loose, and the hips slope the other way from the shoulders. In front of a seat and going down, the feet come side by side.
- **Looking.** The eyes and neck go first, then the chest, and the feet step round last. Looking down bends the neck and upper back. Your own head is left out of your view and drawn in mirrors.
- **Hands.** Everything a hand does is a small task in [tasks.js](../src/people/motion/tasks.js): a place, a turn, a finger pose from [poses.js](../src/people/motion/poses.js) and how much of it counts just now. An arm goes from what it was doing to that and back again, so anything can be interrupted.
- **Doors.** The nearer hand goes down on the lever and lets go once the door has swung away. An open door is pushed shut with a flat hand. The door gives the hand a quarter of a second to get there. From more than about half a metre away the arm only goes out towards it.
- **Beside a wall** the body moves over a few centimetres and the arm on that side comes in front.
- **Somebody else.** Changing character carries the steps, the seat and whatever the hands were doing over to the new body.

The person reading at the table uses the same skeleton with [motion of their own](../src/people/motion/seated.js). It is a function of time, so a saved view always finds the same moment. It finds the seat and the edge of the table with the actual clothes.

`scripts/people/motion.py` turns the Rocketbox recordings into `public/life/motion.mesh`.

## The sofa, the controller and Poppy

[The seating path](../src/play/seating.js) goes down to the controller, closes the hand, steps back round the floor cushion and lowers onto the sofa, which gives slightly. All of it is a function of elapsed time, so a dropped frame lands on the same path. [The seat](../src/play/seat.js) turns those numbers into a place for the eyes and one for the feet. From further away you walk up to the controller first. Somebody with short legs sits closer to the edge.

The controller is held by your own hands. [The grip](../src/people/motion/grip.js) was fitted to the shape of the pad for small and large hands, and the thumbs and triggers follow the keys. The TV fills the view from the sofa, so hands in your lap would be out of sight. [A second lens](../src/play/lap.js) therefore looks down at them and places them below the screen. It starts as the ordinary view and only turns down as the pad is taken, so there is no cut.

The game and audio are built before the walk starts, which removes the freeze on the first pickup. To reach Poppy you go down with the knees and the back ([stoop.js](../src/people/motion/stoop.js)). She is lifted after both hands close and released once she is on the floor. If you walk off while still bent over, your head stops at a wall and Poppy is drawn in before she reaches it.

A tapered body-shaped shade follows the eye as well ([visitor.js](../src/lighting/visitor.js)). It darkens nearby steps and walls between you and a lamp.

## Check it

`python scripts/arrive.py NAME` plays the whole homecoming in Chrome with key and mouse events. It covers the door, two flights, a mid-flight stop, a reversal, the lounge, the sofa, a sideways step at the counter and the walk back down. Add `--record 18` for a movie. Leave it off to measure frame times. Results stay in `private/firstperson/`. `npm test` runs the same route against the walker at several frame rates. It also checks the body on a very small and a very tall person: no foot slips or sinks by 5 mm while it is down, knees bend one way, no joint jolts, both hands stay on the controller, and a bent head stays out of the walls.
