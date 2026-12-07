export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.hostname === "interoperable-context.md") {
			url.hostname = "interoperable.md";
			return Response.redirect(url.toString(), 301);
		}
		return env.ASSETS.fetch(request);
	},
};
