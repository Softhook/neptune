// An off-screen canvas to paint a picture on once, and draw with image(). p5 adds each one it makes to the
// page and to a list, where it would stay for ever. This takes it off both, so it goes when its owner does.
// (Its own remove() also empties it)
function createSprite(spriteWidth, spriteHeight) {
  const sprite = createGraphics(spriteWidth, spriteHeight);
  sprite.elt.remove();
  const made = p5.instance._elements;
  made.splice(made.indexOf(sprite), 1);
  return sprite;
}
