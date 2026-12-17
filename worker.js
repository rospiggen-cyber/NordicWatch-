export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.hostname !== 'nordicwatch.eu') return new Response(null, {status:404})
    if (url.protocol === 'http:') {
      url.protocol = 'https:'
      url.port = ''
      return Response.redirect(url.href, 308)
    }
    return env.ASSETS.fetch(request)
  }
}
