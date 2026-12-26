// Hand poses as plain numbers, in degrees. Five rows, thumb to little finger:
// [spread, first, middle and last joint]. Curl is towards the palm. For the
// thumb, spread swings it out in front of the palm.
const r=rows=>Float32Array.from(rows.flat(),d=>d*Math.PI/180)
export const poses={
  // Hanging at ease. Fingers curl a little more towards the small one.
  relaxed:r([[8,4,10,12],[3,14,22,12],[0,20,27,14],[-2,24,30,16],[-6,26,32,18]]),
  open:r([[2,-6,2,4],[6,2,6,4],[0,3,7,4],[-4,4,8,5],[-10,5,10,6]]),
  // Around a grip. The controller itself has a closer fit in grip.js.
  pad:r([[30,12,24,22],[4,34,44,18],[0,56,58,28],[-2,60,60,30],[-4,62,58,30]]),
  // Picking up something as wide as the hand, thumb opposite the fingers.
  pinch:r([[34,16,26,18],[7,30,34,20],[1,30,38,22],[-4,32,38,22],[-9,34,36,20]]),
  // Flat against a push plate or a door.
  push:r([[-6,-4,4,6],[8,-6,6,4],[1,-6,6,4],[-6,-5,7,5],[-14,-3,9,6]]),
  // Closed over a lever.
  lever:r([[38,18,26,22],[2,48,56,30],[0,54,58,32],[-2,56,58,32],[-4,58,56,32]]),
  // Fingertips drawn along fur.
  pet:r([[14,2,10,10],[6,14,20,12],[0,16,22,12],[-5,18,23,13],[-11,20,24,14]]),
  // A broad support under a warm weight.
  cradle:r([[16,2,14,14],[6,16,24,14],[0,18,26,16],[-5,20,27,16],[-10,22,28,16]]),
  // Four fingers behind a cover, the thumb on the page.
  book:r([[-14,30,30,14],[4,10,16,10],[0,10,17,10],[-3,11,18,11],[-8,12,20,12]]),
  // Resting on a table top.
  rest:r([[10,2,10,12],[4,10,24,14],[0,12,26,15],[-3,13,28,16],[-8,14,28,17]]),
  // One finger under a page.
  page:r([[26,14,18,16],[4,20,22,12],[0,36,34,18],[-2,44,40,22],[-5,48,42,24]])
}
