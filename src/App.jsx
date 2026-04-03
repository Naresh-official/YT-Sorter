import { useState, useRef, useEffect } from "react";
import { useGoogleLogin, googleLogout } from "@react-oauth/google";
import {
	PlaySquare,
	LogOut,
	CheckCircle2,
	ArrowRight,
	Loader2,
	Music,
	SortAsc,
	XCircle,
	ListMusic,
} from "lucide-react";
import {
	fetchPlaylistDetails,
	fetchAllPlaylistItems,
	reorderPlaylistItems,
	fetchMyPlaylists,
} from "./api";

const Steps = {
	INPUT: 0,
	FETCHING: 1,
	SORTING: 2,
	REORDERING: 3,
	DONE: 4,
};

const setCookie = (name, value, days) => {
	let expires = "";
	if (days) {
		const date = new Date();
		date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000);
		expires = "; expires=" + date.toUTCString();
	}
	document.cookie =
		name +
		"=" +
		encodeURIComponent(value) +
		expires +
		"; path=/; SameSite=Lax";
};

const getCookie = (name) => {
	const nameEQ = name + "=";
	const ca = document.cookie.split(";");
	for (let i = 0; i < ca.length; i++) {
		let c = ca[i];
		while (c.charAt(0) === " ") c = c.substring(1, c.length);
		if (c.indexOf(nameEQ) === 0)
			return decodeURIComponent(c.substring(nameEQ.length, c.length));
	}
	return null;
};

const removeCookie = (name) => {
	document.cookie = name + "=; Max-Age=-99999999; path=/";
};

function App() {
	const [token, setToken] = useState(() => getCookie("yt_token"));
	const [profile, setProfile] = useState(() => {
		const saved = getCookie("yt_profile");
		try {
			return saved ? JSON.parse(saved) : null;
		} catch {
			return null;
		}
	});
	const [selectedPlaylistId, setSelectedPlaylistId] = useState(null);
	const [myPlaylists, setMyPlaylists] = useState([]);
	const [isLoadingPlaylists, setIsLoadingPlaylists] = useState(false);

	const [currentStep, setCurrentStep] = useState(Steps.INPUT);
	const [songs, setSongs] = useState([]);
	const [sortedSongs, setSortedSongs] = useState([]);
	const [playlistInfo, setPlaylistInfo] = useState(null);

	const [progress, setProgress] = useState({ current: 0, total: 0 });
	const [error, setError] = useState(null);

	const abortControllerRef = useRef(null);

	const login = useGoogleLogin({
		onSuccess: (tokenResponse) => {
			setToken(tokenResponse.access_token);
			setCookie("yt_token", tokenResponse.access_token, 7);
			fetchUserProfile(tokenResponse.access_token);
		},
		scope: "https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/userinfo.profile",
		onError: (err) => setError("Login Failed: " + err.message),
		prompt: "select_account",
	});

	const fetchUserProfile = async (accessToken) => {
		try {
			const res = await fetch(
				"https://www.googleapis.com/oauth2/v1/userinfo?alt=json",
				{
					headers: { Authorization: `Bearer ${accessToken}` },
				},
			);
			const data = await res.json();
			setProfile(data);
			setCookie("yt_profile", JSON.stringify(data), 7);
		} catch (e) {
			console.error("Failed to fetch profile", e);
		}
	};

	const handleLogout = () => {
		googleLogout();
		setToken(null);
		setProfile(null);
		removeCookie("yt_token");
		removeCookie("yt_profile");
		resetState();
		setMyPlaylists([]);
	};

	const resetState = () => {
		setCurrentStep(Steps.INPUT);
		setSongs([]);
		setSortedSongs([]);
		setPlaylistInfo(null);
		setProgress({ current: 0, total: 0 });
		setError(null);
		setSelectedPlaylistId(null);
		if (abortControllerRef.current) {
			abortControllerRef.current.abort();
			abortControllerRef.current = null;
		}
	};

	const handleStop = () => {
		if (abortControllerRef.current) {
			abortControllerRef.current.abort();
			setError("Process stopped by user.");
			setCurrentStep(Steps.INPUT);
			abortControllerRef.current = null;
		}
	};

	useEffect(() => {
		if (token) {
			loadPlaylists(token);
		}
	}, [token]);

	const loadPlaylists = async (accessToken) => {
		setIsLoadingPlaylists(true);
		try {
			const result = await fetchMyPlaylists(accessToken);
			setMyPlaylists(result);
		} catch (err) {
			setError("Failed to load your playlists: " + err.message);
		} finally {
			setIsLoadingPlaylists(false);
		}
	};

	const handleProcess = async (playlistId) => {
		setError(null);
		setSelectedPlaylistId(playlistId);

		if (!playlistId) {
			setError("Invalid playlist ID.");
			return;
		}

		abortControllerRef.current = new AbortController();
		const signal = abortControllerRef.current.signal;

		try {
			setCurrentStep(Steps.FETCHING);
			const infoRes = await fetchPlaylistDetails(
				playlistId,
				token,
				signal,
			);

			if (!infoRes.items || infoRes.items.length === 0) {
				throw new Error("Playlist not found or is private.");
			}

			const pInfo = infoRes.items[0].snippet;
			setPlaylistInfo(pInfo);

			const items = await fetchAllPlaylistItems(
				playlistId,
				token,
				(current, total) => {
					setProgress({ current, total });
				},
				signal,
			);

			setSongs(items);

			setCurrentStep(Steps.SORTING);
			await new Promise((r) => setTimeout(r, 800)); // maintain smooth ux
			if (signal.aborted) throw new Error("Aborted");

			const sorted = [...items].sort((a, b) =>
				a.title.localeCompare(b.title, undefined, {
					sensitivity: "base",
				}),
			);
			setSortedSongs(sorted);

			setCurrentStep(Steps.REORDERING);
			setProgress({ current: 0, total: sorted.length });

			await reorderPlaylistItems(
				playlistId,
				sorted,
				token,
				(current, total) => {
					setProgress({ current, total });
				},
				signal,
			);

			setCurrentStep(Steps.DONE);
			abortControllerRef.current = null;
		} catch (err) {
			if (err.message === "Aborted" || err.name === "CanceledError") {
				console.log("Process aborted successfully.");
				return;
			}
			if (err.response?.status === 401) {
				handleLogout();
				setError("Session expired. Please sign in again.");
				return;
			}
			console.error(err);
			setError(
				err.response?.data?.error?.message ||
					err.message ||
					"An error occurred during processing.",
			);
			setCurrentStep(Steps.INPUT);
			abortControllerRef.current = null;
		}
	};

	const isProcessing = currentStep > Steps.INPUT && currentStep < Steps.DONE;

	return (
		<div className="min-h-screen flex flex-col relative overflow-hidden bg-[radial-gradient(circle_at_top_right,#1a1c29,#0d0f14)] text-gray-50 font-sans">
			{/* Background Shapes */}
			<div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10 pointer-events-none opacity-20">
				<div className="absolute top-[-100px] right-[-50px] w-[500px] h-[500px] bg-rose-500 rounded-full blur-[120px]"></div>
				<div className="absolute bottom-[-200px] left-[-150px] w-[600px] h-[600px] bg-indigo-500 rounded-full blur-[120px]"></div>
				<div className="absolute top-[40%] left-[60%] w-[400px] h-[400px] bg-teal-400 rounded-full blur-[120px]"></div>
			</div>

			{/* Header */}
			<header className="flex justify-between items-center px-6 md:px-12 py-5 border-b border-white/5 bg-slate-900/40 backdrop-blur-xl sticky top-0 z-20">
				<div className="flex items-center gap-3">
					<PlaySquare
						className="text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.6)]"
						size={32}
					/>
					<span className="text-2xl font-bold bg-linear-to-br from-white to-gray-400 bg-clip-text text-transparent tracking-tight">
						YT Sorter
					</span>
				</div>

				{profile ? (
					<div className="flex items-center gap-3 bg-white/5 px-4 py-1.5 rounded-full border border-white/10 hover:bg-white/10 transition-colors">
						<span className="font-medium text-sm hidden sm:block">
							{profile.given_name || profile.name}
						</span>
						<img
							src={profile.picture}
							alt="Profile"
							className="w-8 h-8 rounded-full border-2 border-white/20 object-cover"
							referrerPolicy="no-referrer"
						/>
						<LogOut
							className="text-gray-400 hover:text-red-400 cursor-pointer transition-colors ml-1"
							size={20}
							onClick={handleLogout}
							title="Logout"
						/>
					</div>
				) : (
					<button
						className="flex items-center gap-2 px-6 py-2.5 bg-white text-slate-900 rounded-xl font-semibold hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(255,255,255,0.2)] transition-all"
						onClick={() => login()}
					>
						<img
							src="https://www.svgrepo.com/show/475656/google-color.svg"
							alt="G"
							width={18}
						/>
						Sign in
					</button>
				)}
			</header>

			{/* Main Content */}
			<main className="flex-1 w-full max-w-5xl mx-auto px-6 py-12 md:py-20 flex flex-col items-center">
				{!token ? (
					<div className="text-center max-w-3xl pt-10">
						<h1 className="text-5xl md:text-7xl font-extrabold mb-6 tracking-tight leading-tight">
							Organize your <br />
							<span className="bg-linear-to-br from-rose-500 via-pink-500 to-orange-400 bg-clip-text text-transparent">
								Music Libraries
							</span>
						</h1>
						<p className="text-lg md:text-xl text-gray-400 max-w-2xl mx-auto mb-10 leading-relaxed">
							Connect your YouTube Music account to automatically
							sort your playlists in perfect alphabetical order.
							Clean, fast, and completely automated.
						</p>
						<button
							className="inline-flex items-center gap-3 px-8 py-4 bg-white text-slate-900 rounded-full font-bold text-lg hover:scale-105 hover:shadow-[0_10px_30px_rgba(255,255,255,0.3)] transition-all"
							onClick={() => login()}
						>
							<img
								src="https://www.svgrepo.com/show/475656/google-color.svg"
								alt="G"
								width={24}
							/>
							Get Started Now
						</button>
					</div>
				) : (
					<div className="w-full flex flex-col gap-8">
						{/* Input Panel */}
						<div className="bg-linear-to-b from-slate-800/60 to-slate-900/80 border border-white/10 rounded-[24px] p-8 md:p-10 shadow-2xl backdrop-blur-md">
							<div className="flex justify-between items-center mb-8">
								<h2 className="text-2xl font-bold flex items-center gap-3">
									<ListMusic
										className="text-rose-500"
										size={28}
									/>
									{currentStep === Steps.INPUT
										? "Your Playlists"
										: "Processing Playlist"}
								</h2>
								{isProcessing && (
									<div className="flex items-center gap-4">
										<span className="px-5 py-2 font-semibold text-sm rounded-full bg-white/10 border border-white/20 uppercase tracking-widest animate-pulse hidden sm:block">
											Processing...
										</span>
										<button
											className="flex items-center gap-2 px-4 py-2 bg-red-500/15 text-red-500 border border-red-500/30 font-semibold rounded-lg hover:bg-red-500/25 transition-all text-sm"
											onClick={handleStop}
											title="Stop"
										>
											<XCircle size={18} />
											Stop
										</button>
									</div>
								)}
								{currentStep === Steps.DONE && (
									<div className="flex items-center gap-4">
										<span className="px-5 py-2 font-semibold text-sm rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase tracking-widest">
											Complete
										</span>
										<button
											className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-lg transition-all text-sm"
											onClick={resetState}
										>
											<ListMusic size={18} />
											View All Playlists
										</button>
									</div>
								)}
							</div>

							{currentStep === Steps.INPUT && (
								<div className="mb-6">
									{isLoadingPlaylists ? (
										<div className="flex flex-col items-center justify-center py-12">
											<Loader2
												className="animate-spin text-rose-500 mb-4"
												size={48}
											/>
											<p className="text-gray-400 text-lg">
												Loading your playlists...
											</p>
										</div>
									) : myPlaylists.length > 0 ? (
										<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
											{myPlaylists.map((playlist) => (
												<button
													key={playlist.id}
													onClick={() =>
														handleProcess(
															playlist.id,
														)
													}
													className="flex flex-col text-left bg-black/40 border border-white/5 rounded-xl overflow-hidden hover:bg-white/10 hover:-translate-y-1 hover:shadow-[0_10px_20px_rgba(0,0,0,0.3)] hover:border-rose-500/30 transition-all group"
												>
													<div className="w-full aspect-video bg-gray-800 relative overflow-hidden flex items-center justify-center">
														{playlist.thumbnail ? (
															<img
																src={
																	playlist.thumbnail
																}
																alt={
																	playlist.title
																}
																className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
															/>
														) : (
															<ListMusic
																className="text-gray-600"
																size={40}
															/>
														)}
														{playlist.itemCount !==
															undefined && (
															<div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur-sm text-xs font-semibold px-2 py-1 rounded">
																{
																	playlist.itemCount
																}{" "}
																items
															</div>
														)}
													</div>
													<div className="p-4 flex-1 w-full">
														<h3 className="font-semibold text-gray-100 line-clamp-2 leading-tight group-hover:text-rose-400 transition-colors">
															{playlist.title}
														</h3>
													</div>
												</button>
											))}
										</div>
									) : (
										<div className="text-center py-12 bg-white/5 rounded-xl border border-white/5">
											<ListMusic
												className="mx-auto text-gray-500 mb-4"
												size={48}
											/>
											<p className="text-gray-400 text-lg">
												No playlists found on your
												account.
											</p>
											<button
												onClick={() =>
													loadPlaylists(token)
												}
												className="mt-4 px-6 py-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors font-medium"
											>
												Refresh
											</button>
										</div>
									)}
								</div>
							)}

							{error && (
								<div className="text-red-400 bg-red-500/10 border border-red-500/30 px-5 py-4 rounded-xl mb-6 font-medium block">
									{error}
								</div>
							)}

							{/* Progress Stepper */}
							{currentStep > Steps.INPUT && (
								<div className="flex flex-col md:flex-row justify-between relative max-w-3xl mx-auto my-12 gap-6 md:gap-0">
									<div className="hidden md:block absolute top-[20px] left-[10%] right-[10%] h-[2px] bg-white/10 z-0"></div>

									<StepItem
										id={Steps.FETCHING}
										current={currentStep}
										icon={<Music size={18} />}
										label="Fetching"
									/>
									<StepItem
										id={Steps.SORTING}
										current={currentStep}
										icon={<SortAsc size={18} />}
										label="Sorting"
									/>
									<StepItem
										id={Steps.REORDERING}
										current={currentStep}
										icon={<ArrowRight size={18} />}
										label="Reordering"
									/>
								</div>
							)}

							{/* Progress Count Details */}
							{currentStep === Steps.FETCHING &&
								progress.total > 0 && (
									<p className="text-center text-rose-400 font-medium text-lg mt-4 animate-pulse">
										Fetched{" "}
										<strong className="text-white">
											{progress.current}
										</strong>{" "}
										songs so far...
									</p>
								)}
							{currentStep === Steps.REORDERING &&
								progress.total > 0 && (
									<p className="text-center text-rose-400 font-medium text-lg mt-4 animate-pulse">
										Reordered{" "}
										<strong className="text-white">
											{progress.current}
										</strong>{" "}
										of{" "}
										<strong className="text-white">
											{progress.total}
										</strong>{" "}
										songs...
									</p>
								)}

							{currentStep === Steps.DONE && (
								<div className="text-center mt-8 p-8 bg-emerald-500/10 rounded-2xl border border-emerald-400/20">
									<CheckCircle2
										className="mx-auto text-emerald-400 mb-5 drop-shadow-[0_0_12px_rgba(52,211,153,0.5)]"
										size={64}
									/>
									<h3 className="text-2xl font-bold text-white mb-2">
										Playlist Successfully Sorted!
									</h3>
									<p className="text-gray-400 mb-6 text-lg">
										Your perfectly organized alphabetical
										playlist is ready in your library.
									</p>
									<a
										href={`https://music.youtube.com/playlist?list=${selectedPlaylistId}`}
										target="_blank"
										rel="noreferrer"
										className="inline-flex items-center gap-2 bg-linear-to-br from-emerald-400 to-emerald-600 text-slate-900 font-bold px-8 py-4 rounded-xl hover:-translate-y-1 hover:shadow-[0_10px_25px_rgba(52,211,153,0.4)] transition-all"
									>
										<PlaySquare size={20} />
										Open in YouTube Music
									</a>
								</div>
							)}
						</div>

						{/* Content Display (Songs list) */}
						{songs.length > 0 && (
							<div className="bg-linear-to-b from-slate-800/50 to-slate-900/60 border border-white/5 rounded-[24px] p-6 md:p-8 shadow-xl backdrop-blur-sm">
								<div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
									<h2 className="text-2xl font-bold flex items-center gap-3">
										<Music
											className="text-rose-500"
											size={28}
										/>
										{playlistInfo?.title || "Songs"} (
										{currentStep >= Steps.SORTING
											? sortedSongs.length
											: songs.length}
										)
									</h2>
									<span className="text-rose-400 font-semibold bg-rose-500/10 px-5 py-2 rounded-full border border-rose-500/20 text-sm tracking-wide">
										{currentStep >= Steps.SORTING
											? "Alphabetical Order A-Z"
											: "Original Order"}
									</span>
								</div>

								<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[600px] overflow-y-auto pr-3 pb-2 custom-scrollbar">
									{(currentStep >= Steps.SORTING
										? sortedSongs
										: songs
									).map((song, index) => (
										<div
											key={`${song.playlistItemId}-${currentStep}-${index}`}
											className="flex items-center gap-4 p-4 bg-white/5 border border-white/5 rounded-2xl hover:bg-white/10 hover:-translate-y-1 hover:shadow-xl transition-all group"
										>
											<span className="w-6 text-center text-gray-500 font-bold text-lg">
												{index + 1}
											</span>
											{song.thumbnail ? (
												<img
													src={song.thumbnail}
													alt="thumb"
													className="w-[64px] h-[48px] rounded-lg object-cover shadow-md group-hover:scale-105 transition-transform"
												/>
											) : (
												<div className="w-[64px] h-[48px] bg-gray-800 rounded-lg shadow-md"></div>
											)}
											<div className="flex-1 min-w-0">
												<div className="font-semibold text-white whitespace-nowrap overflow-hidden text-ellipsis mb-1">
													{song.title}
												</div>
												<div className="text-sm text-gray-400 whitespace-nowrap overflow-hidden text-ellipsis">
													{song.artist}
												</div>
											</div>
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				)}
			</main>
		</div>
	);
}

function StepItem({ id, current, icon, label }) {
	const isCurrent = current === id;
	const isCompleted = current > id;

	return (
		<div
			className={`flex md:flex-col items-center gap-4 md:gap-3 relative z-10 w-full md:w-24 ${isCurrent ? "text-rose-400" : isCompleted ? "text-white" : "text-gray-500"} font-semibold`}
		>
			<div
				className={`w-12 h-12 rounded-full border-2 flex items-center justify-center transition-all duration-300
        ${
			isCurrent
				? "bg-rose-500 border-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.5)] scale-110"
				: isCompleted
					? "bg-emerald-500 border-emerald-500 text-slate-900"
					: "bg-slate-900 border-white/20 text-gray-400"
		}
      `}
			>
				{isCurrent ? (
					<Loader2 size={20} className="animate-spin" />
				) : isCompleted ? (
					<CheckCircle2 size={20} className="text-slate-900" />
				) : (
					icon
				)}
			</div>
			<span>{label}</span>
		</div>
	);
}

export default App;
