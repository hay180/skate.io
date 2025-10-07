# 🐧 Ice Cutter.io

A real-time multiplayer .io game. Just visit the URL and play with friends!

## 🎮 For Players

Just go to **your-game-url.com** and play! No installation needed.

- **Movement**: WASD or Arrow Keys
- **Dash**: SHIFT (5s boost, 20s cooldown)
- **Goal**: Cut trails to create holes, avoid falling in!

## 🚀 Quick Deploy (For Developers)

### Option 1: Railway (Easiest - Free)

1. **Create a [Railway](https://railway.app) account**

2. **Deploy from GitHub**:
   - Push this code to GitHub
   - Click "New Project" on Railway
   - Select "Deploy from GitHub repo"
   - Choose your repo
   - Railway auto-detects Node.js and deploys!

3. **Get your URL**: Railway gives you a URL like `your-game.railway.app`

4. **Share with friends!** They just visit the URL and play.

### Option 2: Render (Also Free)

1. **Push code to GitHub**

2. **Go to [Render](https://render.com)**:
   - New → Web Service
   - Connect your GitHub repo
   - Render auto-deploys!

3. **Your game is live** at `your-game.onrender.com`

### Option 3: Heroku

```bash
heroku create your-game-name
git push heroku main
# Live at: https://your-game-name.herokuapp.com
```

### Option 4: Any VPS (DigitalOcean, AWS, etc.)

```bash
# SSH into server
git clone your-repo
cd skate.io
npm install
npm install -g pm2
pm2 start server.js
pm2 save
```

## 🌐 Custom Domain

Want `skate.io` or `yourgame.io`?

1. Buy domain (Namecheap, Google Domains, etc.)
2. Point DNS to your deployment:
   - Railway/Render: Add custom domain in settings
   - VPS: Point A record to your server IP
3. SSL is automatic on Railway/Render/Heroku

## 🔧 Tech Stack

- **Frontend**: HTML5 Canvas, WebSocket client
- **Backend**: Node.js, WebSocket server (ws library)
- **Deployment**: Works on any Node.js platform

## 📁 Files

```
skate.io/
├── index.html   # Game UI
├── styles.css   # Styling
├── game.js      # Client game logic + WebSocket
├── server.js    # Multiplayer server
├── package.json # Dependencies
```

## 🎯 How It Works

1. Player visits your URL
2. Browser connects to WebSocket server
3. Server syncs all players in real-time
4. Everyone sees each other instantly!

## ⚙️ Environment Variables

```bash
PORT=8080  # Optional (platforms set this automatically)
```

## 🎨 Customization

Edit in `game.js`:
- `GAME_WIDTH/HEIGHT`: Map size
- `MAX_SPEED`: Movement speed
- `COLORS`: Player colors

## 💰 Hosting Costs

- **Railway/Render Free Tier**: $0/month (perfect for this)
- **Heroku**: Free tier available
- **VPS**: ~$5/month (DigitalOcean, etc.)

## 🐛 Common Issues

**"Can't connect to server"**
- Make sure deployment is running (check Railway/Render logs)
- WebSocket needs same host as HTTP (already configured)

**"Too much lag"**
- Upgrade to paid tier for more resources
- Check server logs for errors

## 📝 License

MIT - Feel free to use and modify!

---

**Ready to deploy?** Push to GitHub, connect to Railway, and you're live in 2 minutes! 🚀
# skate.io
