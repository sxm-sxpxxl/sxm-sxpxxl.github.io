// Site-wide behaviour that belongs to no tab.

// The site's pictures are not dragged out as a ghost copy; links drag as usual.
// -webkit-user-drag covers Chromium and Safari, this covers Firefox.
export function installDragGuard(doc) {
  const onDragStart = (e) => {
    const t = e.target;
    if (t && t.nodeType === 1 && t.closest('#px img')) e.preventDefault();
  };
  doc.addEventListener('dragstart', onDragStart);
  return () => doc.removeEventListener('dragstart', onDragStart);
}
