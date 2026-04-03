import axios from "axios";

const BASE_URL = "https://www.googleapis.com/youtube/v3";

export const fetchPlaylistDetails = async (playlistId, accessToken, signal) => {
	const response = await axios.get(`${BASE_URL}/playlists`, {
		headers: { Authorization: `Bearer ${accessToken}` },
		params: {
			part: "snippet,status",
			id: playlistId,
		},
		signal,
	});
	return response.data;
};

export const fetchMyPlaylists = async (accessToken, signal) => {
	let playlists = [];
	let nextPageToken = null;

	do {
		if (signal?.aborted) throw new Error("Aborted");

		const response = await axios.get(`${BASE_URL}/playlists`, {
			headers: { Authorization: `Bearer ${accessToken}` },
			params: {
				part: "snippet,contentDetails",
				mine: true,
				maxResults: 50,
				pageToken: nextPageToken,
			},
			signal,
		});

		const newPlaylists = response.data.items.map((item) => ({
			id: item.id,
			title: item.snippet.title,
			thumbnail: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url || "",
			itemCount: item.contentDetails?.itemCount,
		}));

		playlists = [...playlists, ...newPlaylists];
		nextPageToken = response.data.nextPageToken;
	} while (nextPageToken);

	return playlists;
};

export const fetchAllPlaylistItems = async (
	playlistId,
	accessToken,
	onProgress,
	signal,
) => {
	let items = [];
	let nextPageToken = null;

	do {
		if (signal?.aborted) throw new Error("Aborted");

		const response = await axios.get(`${BASE_URL}/playlistItems`, {
			headers: { Authorization: `Bearer ${accessToken}` },
			params: {
				part: "snippet",
				playlistId,
				maxResults: 50,
				pageToken: nextPageToken,
			},
			signal,
		});

		const newItems = response.data.items.map((item) => ({
			playlistItemId: item.id,
			videoId: item.snippet.resourceId.videoId,
			title: item.snippet.title,
			artist: item.snippet.videoOwnerChannelTitle || "Unknown Artist",
			thumbnail: item.snippet.thumbnails?.default?.url || "",
			originalPosition: item.snippet.position,
		}));

		items = [...items, ...newItems];
		nextPageToken = response.data.nextPageToken;

		if (onProgress) {
			onProgress(items.length, response.data.pageInfo.totalResults);
		}
	} while (nextPageToken);

	return items;
};

export const reorderPlaylistItems = async (
	playlistId,
	sortedItems,
	accessToken,
	onProgress,
	signal,
) => {
	let count = 0;

	for (let i = 0; i < sortedItems.length; i++) {
		if (signal?.aborted) throw new Error("Aborted");

		const item = sortedItems[i];

		// Skip if it's already in the correct position
		if (item.originalPosition === i) {
			count++;
			if (onProgress) onProgress(count, sortedItems.length);
			continue;
		}

		try {
			await axios.put(
				`${BASE_URL}/playlistItems?part=snippet`,
				{
					id: item.playlistItemId,
					snippet: {
						playlistId,
						position: i,
						resourceId: {
							kind: "youtube#video",
							videoId: item.videoId,
						},
					},
				},
				{
					headers: { Authorization: `Bearer ${accessToken}` },
					signal,
				},
			);
			count++;
			if (onProgress) {
				onProgress(count, sortedItems.length);
			}

			await new Promise((resolve) => setTimeout(resolve, 300));
		} catch (error) {
			if (axios.isCancel(error) || error.message === "Aborted") {
				throw error;
			}
			console.error(`Failed to reorder video ${item.videoId}`, error);
		}
	}

	return count;
};
