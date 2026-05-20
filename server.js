/*
  Minimal WebSocket signaling server for Render.

  This server only exchanges:
  - room join messages
  - WebRTC offers
  - WebRTC answers
  - ICE candidates
  - hangup messages

  It does NOT relay video/audio.
  WebRTC media remains peer-to-peer.

  Local setup:
  1. npm init -y
  2. npm install ws
  3. node server.js
  4. Open index.html and use:
     ws://localhost:3000

  Render setup:
  1. Push this file and package.json to GitHub.
  2. Create a new Render Web Service.
  3. Build command:
     npm install
  4. Start command:
     npm start
  5. In index.html, use:
     wss://your-render-app.onrender.com
*/

var WebSocket = require("ws");

var PORT = process.env.PORT || 3000;
var wss = new WebSocket.Server({ port: PORT });

var rooms = {};

function safeSend(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcastToRoom(room, sender, data) {
  var list = rooms[room];
  var i;

  if (!list) {
    return;
  }

  for (i = 0; i < list.length; i++) {
    if (list[i] !== sender) {
      safeSend(list[i], data);
    }
  }
}

function removeFromRooms(ws) {
  var room;
  var list;
  var i;

  for (room in rooms) {
    if (rooms.hasOwnProperty(room)) {
      list = rooms[room];

      for (i = list.length - 1; i >= 0; i--) {
        if (list[i] === ws) {
          list.splice(i, 1);

          broadcastToRoom(room, ws, {
            type: "peer-left",
            room: room,
            clientId: ws.clientId || "unknown"
          });
        }
      }

      if (list.length === 0) {
        delete rooms[room];
      }
    }
  }
}

wss.on("connection", function (ws) {
  ws.room = null;
  ws.clientId = null;

  ws.on("message", function (message) {
    var data;
    var room;
    var isInitiator;

    try {
      data = JSON.parse(message);
    } catch (e) {
      return;
    }

    if (!data || !data.type) {
      return;
    }

    if (data.type === "join") {
      room = String(data.room || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

      if (!room) {
        safeSend(ws, {
          type: "error",
          message: "Invalid room."
        });
        return;
      }

      ws.room = room;
      ws.clientId = data.clientId || String(Math.floor(Math.random() * 1000000000));

      if (!rooms[room]) {
        rooms[room] = [];
      }

      isInitiator = rooms[room].length === 0;

      if (rooms[room].length >= 2) {
        safeSend(ws, {
          type: "error",
          message: "Room is full. This simple server supports 2 peers per room."
        });
        return;
      }

      rooms[room].push(ws);

      safeSend(ws, {
        type: "room-info",
        room: room,
        isInitiator: isInitiator,
        count: rooms[room].length,
        clientId: "server"
      });

      broadcastToRoom(room, ws, {
        type: "peer-joined",
        room: room,
        clientId: ws.clientId
      });

      console.log("Client joined room", room, "count:", rooms[room].length);
      return;
    }

    if (!ws.room) {
      return;
    }

    data.room = ws.room;
    data.clientId = ws.clientId;

    broadcastToRoom(ws.room, ws, data);
  });

  ws.on("close", function () {
    removeFromRooms(ws);
  });

  ws.on("error", function () {
    removeFromRooms(ws);
  });
});

console.log("Signaling server running on port " + PORT);
