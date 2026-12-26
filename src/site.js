// Where the files in public/ are served from. The build uses relative
// addresses, so one bundle works at the root of a server and in a folder such
// as GitHub Pages. Node has no import.meta.env and keeps the root.
export const site=import.meta.env?.BASE_URL??'/'
