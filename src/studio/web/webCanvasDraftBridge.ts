/** Plain text handoff does not transfer creator-session reference bindings or media roles. */
export const canvasUnboundReference='[素材待重绑]'
export function canvasDraftFromCreator(prompt:string){
 const matches=[...prompt.matchAll(/@素材\d+/g)]
 return {text:prompt.replace(/@素材\d+/g,canvasUnboundReference),unboundMarkers:matches.length}
}
