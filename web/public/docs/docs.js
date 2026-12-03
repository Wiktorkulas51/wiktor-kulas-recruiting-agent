// Replaces the {{APP_URL}} placeholder with the origin serving this page, so the
// examples copy correctly on any deployment. External file keeps CSP script-src 'self'.
(function fillAppUrl() {
  var origin = window.location.origin;
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  var node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.indexOf("{{APP_URL}}") !== -1) {
      node.nodeValue = node.nodeValue.split("{{APP_URL}}").join(origin);
    }
  }
})();
