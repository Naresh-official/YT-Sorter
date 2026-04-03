# YT Sorter

**Live Application:** [https://yt-sorter.vercel.app](https://yt-sorter.vercel.app)

Organize your YouTube Music and Standard YouTube libraries effortlessly. YT Sorter is a client-side React application that securely connects to your YouTube account, automatically fetches your playlists, and sorts their contents into perfect alphabetical order (A-Z).

## Features

- **Google OAuth Integration**: Secure, single-click sign-in to grant access to your YouTube playlists. Sessions are persisted securely via cookies for 7 days.
- **Playlist Management**: Automatically fetches all your playlists into a clean, modern grid UI.
- **Automated Sorting**: Completely automates the reordering process for large playlists (alphabetically A-Z), utilizing the YouTube Data API.
- **Progress Tracking**: Real-time progress updates are shown as songs are fetched and sequentially reordered.
- **Cancellable Operations**: Built-in process control allows operations to be aborted safely mid-execution.

## Tech Stack

- **Framework**: React 19 + Vite
- **Styling**: Tailwind CSS v4, Lucide React icons
- **Authentication**: `@react-oauth/google`
- **Data & APIs**: YouTube Data API v3 (fetching and modifying tracks), Axios

## Local Setup

1. **Clone the repository:**

    ```bash
    git clone https://github.com/your-username/yt-sorter.git
    cd yt-sorter
    ```

2. **Install dependencies:**

    ```bash
    npm install
    ```

3. **Configure Environment Variables:**
   Create a `.env` file in the root directory. You will need to obtain a Google Client ID from the [Google Cloud Console](https://console.cloud.google.com/) configured for Web applications.

    ```env
    VITE_GOOGLE_CLIENT_ID="your_google_client_id_here"
    ```

    > **Note:** Make sure the YouTube Data API v3 is enabled on your Google Cloud Console project.

4. **Start the development server:**

    ```bash
    npm run dev
    ```

5. Open your browser and navigate to the local URL provided by Vite (e.g., `http://localhost:5173`).

## License

MIT License
