# Im2Im Studio

A React app that runs in your browser and connects directly to a GPU API in Colab. No local Python backend.

## Start the web app

```powershell
.\start.ps1
```

The script installs dependencies if needed, starts Vite in a separate window, and opens http://127.0.0.1:5173.

## Start Colab

1. Upload and open `Qwen2_1_Im2Im_Colab.ipynb` in Google Colab.
2. Run each cell in order. The model-loading cell may take a while.
3. Run **Start API + ngrok**. Enter your ngrok auth token when prompted.
4. Copy the printed HTTPS URL and API key into the React app, then connect.

The model API is the backend and runs in Colab, not on your PC. Start its notebook cell manually; a local PowerShell script cannot launch a GPU runtime in your Google account. Leave that runtime running while you create images. The API key is held in the browser's memory and is not saved. Keep the ngrok URL and API key private.
