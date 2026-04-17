const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const io = new Server(server, {
  cors: {
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} is not allowed by Socket.IO CORS`));
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/", (req, res) => {
  res.json({
    name: "ChatConnect backend",
    status: "running",
    frontendDeployedSeparately: true,
    allowedOrigins,
  });
});

// Socket.IO connection handler
io.on("connection", (socket) => {
  console.log("A user connected");

  let currentRoom = "general";
  let userName = "Anonymous";

  // Join default room
  socket.join(currentRoom);
  updateRoomCount(currentRoom);

  // Handle room joining
  socket.on("join room", (roomName) => {
    socket.leave(currentRoom);
    currentRoom = roomName;
    socket.join(currentRoom);
    updateRoomCount(currentRoom);

    // Send room history (simplified - in production, you'd store this in a database)
    const roomMessages = getRoomMessages(currentRoom);
    socket.emit("room message", roomMessages);
  });

  // Handle room leaving
  socket.on("leave room", (roomName) => {
    socket.leave(roomName);
    updateRoomCount(roomName);
  });

  // Handle new messages
  socket.on("chat message", (data) => {
    const { message, room } = data;
    const messageData = {
      message,
      user: userName,
      timestamp: new Date(),
      room,
    };

    // Store message (simplified - in production, use database)
    storeMessage(messageData);

    // Broadcast the message to all clients in the room
    io.to(room).emit("chat message", messageData);
  });

  // Handle room creation
  socket.on("create room", (roomData) => {
    const { name, description } = roomData;
    // In a real app, you'd validate and store room info
    io.emit("room created", { name, description, members: 1 });
  });

  // Handle typing indicator
  socket.on("typing", (data) => {
    const { room, isTyping } = data;
    socket.to(room).emit("user typing", {
      user: userName,
      room,
      isTyping,
    });
  });

  // Handle disconnection
  socket.on("disconnect", () => {
    console.log("A user disconnected");
    updateRoomCount(currentRoom);
  });
});

// Helper functions for room management
function updateRoomCount(roomName) {
  const room = io.sockets.adapter.rooms.get(roomName);
  const count = room ? room.size : 0;
  io.to(roomName).emit("room count update", { room: roomName, count });
}

function getRoomMessages(roomName) {
  // Simplified - in production, retrieve from database
  if (!global.roomMessages) {
    global.roomMessages = {};
  }
  return global.roomMessages[roomName] || [];
}

function storeMessage(messageData) {
  // Simplified - in production, store in database
  if (!global.roomMessages) {
    global.roomMessages = {};
  }
  if (!global.roomMessages[messageData.room]) {
    global.roomMessages[messageData.room] = [];
  }
  global.roomMessages[messageData.room].push(messageData);

  // Keep only last 50 messages per room
  if (global.roomMessages[messageData.room].length > 50) {
    global.roomMessages[messageData.room] =
      global.roomMessages[messageData.room].slice(-50);
  }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
