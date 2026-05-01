const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "http://localhost:5173", methods: ["GET", "POST"] } });

const WISDOM_SEEDS = [
    "Is absolute freedom actually a burden? (Sartre)",
    "Does modern capitalism destroy the inner self? (Marx)",
    "Are we living in a hyper-reality simulation? (Baudrillard)",
    "Is love an art that requires effort, or a pleasant sensation? (Fromm)",
    "Is constant surveillance changing our fundamental behavior? (Foucault)",
    "Should we embrace the absurdity of life, or rebel against it? (Camus)",
    "What replaces morality when 'God is dead'? (Nietzsche)",
    "Are the things we value just shadows on a cave wall? (Plato)",
    "Can any action truly be universally right, regardless of context? (Kant)",
    "Is human existence fundamentally defined by suffering and desire? (Schopenhauer)",
    "Does finding truth require an irrational leap of faith? (Kierkegaard)",
    "Does societal progress only happen through intense conflict? (Hegel)",
    "Have we forgotten what it actually means to 'exist'? (Heidegger)",
    "Is evil committed by monsters, or by ordinary people following rules? (Arendt)",
    "Do we secretly enjoy the ideologies that oppress us? (Žižek)",
    "Are gender and identity inherent, or constructed by society? (De Beauvoir)",
    "Does the medium we use to communicate alter the message itself? (McLuhan)",
    "Is pop culture designed to keep us passive and obedient? (Adorno)",
    "Have our real lives been entirely replaced by representations? (Debord)",
    "If you didn't know who you would be born as, what rules would you make? (Rawls)",
    "Without laws, is human nature fundamentally violent or peaceful? (Hobbes)",
    "Can a machine ever truly understand human suffering? (Turing/Searle)",
    "Is privacy a fundamental human right, or a modern illusion?",
    "Does the pursuit of happiness actually make us miserable?",
    "Are we morally obligated to disobey unjust laws? (Thoreau/King)",
    "Is true altruism possible, or is every good deed secretly selfish?",
    "Does the universe have a purpose, or is it entirely indifferent to us?",
    "Is beauty an objective truth, or entirely in the eye of the beholder?",
    "Should humanity actively try to conquer death, or accept it as necessary?",
    "Do words restrict what we are capable of thinking? (Wittgenstein)",
    "Is it better to be a dissatisfied human or a satisfied pig? (Mill)",
    "Does power always corrupt, or does it simply reveal who a person truly is?",
    "Are we responsible for the actions of our ancestors?",
    "Is a society without hierarchy biologically impossible?",
    "Does trauma define us, or do we define our trauma? (Frankl)",
    "Should art provoke discomfort, or provide an escape?",
    "Are emotions a biological weakness, or our greatest evolutionary advantage?",
    "If we could delete painful memories, should we?",
    "Is extreme wealth inherently unethical in a world with extreme poverty? (Singer)",
    "Does the concept of 'normal' do more harm than good?"
];

let availableSeeds = [...WISDOM_SEEDS];

const activeTopics = [];
const activeSessions = new Map(); 
const activeAuctions = new Map(); 
const consensusRooms = new Map(); 

const ALPHA = 0.5; const BETA = 0.3; const GAMMA = 0.05;
const AUCTION_DURATION = 10000; // Increased to 10 seconds

function getFeedPayload() {
    return activeTopics.map(topic => {
        const auction = activeAuctions.get(topic.id);
        return { ...topic, auctionEndTime: auction ? auction.endTime : null };
    });
}

// --- NATIVE NLP ENGINE (JACCARD SIMILARITY) ---
function calculateSimilarity(str1, str2) {
    const stopWords = new Set(['is', 'are', 'a', 'the', 'of', 'do', 'does', 'what', 'why', 'how', 'to', 'in', 'it', 'on', 'for', 'we', 'you', 'i', 'and', 'or', 'an']);
    
    // Normalize, strip punctuation, filter small words and stopwords
    const getKeywords = (str) => new Set(
        str.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w))
    );

    const set1 = getKeywords(str1);
    const set2 = getKeywords(str2);

    if (set1.size === 0 || set2.size === 0) return 0;

    let intersection = 0;
    for (let word of set1) { if (set2.has(word)) intersection++; }

    const union = set1.size + set2.size - intersection;
    return intersection / union; // Returns 0.0 to 1.0 (Percentage overlap)
}

io.on('connection', (socket) => {
    activeSessions.set(socket.id, { joinedAt: Date.now() });
    socket.emit('connected_config', { myId: socket.id });
    socket.emit('update_feed', getFeedPayload());

    socket.on('create_topic', (topicText) => {
        // --- PREVENTION OF SIMILAR TOPICS ---
        const THRESHOLD = 0.40; // 40% Keyword Overlap is blocked
        
        // Check active feed
        for (let topic of activeTopics) {
            if (calculateSimilarity(topicText, topic.text) > THRESHOLD) {
                socket.emit('system_error', "Concept rejected. A structurally similar topic is already active.");
                return;
            }
        }
        
        // Check the hidden void (to prevent users from spoiling hidden seeds)
        for (let seed of availableSeeds) {
            if (calculateSimilarity(topicText, seed) > THRESHOLD) {
                socket.emit('system_error', "Concept rejected. This touches upon a latent signal hidden in the Void.");
                return;
            }
        }

        activeTopics.push({
            id: `topic_${Date.now()}`, text: topicText, creatorId: socket.id,
            createdAt: Date.now(), pageRankScore: 0.5, infectionRate: 0.1, netUtility: 0
        });
        runMathematicalEngine();
    });

    socket.on('extract_seed', () => {
        if (availableSeeds.length === 0) {
            socket.emit('system_error', "The Void has been exhausted. No latent concepts remain.");
            return;
        }
        const index = Math.floor(Math.random() * availableSeeds.length);
        const randomSeedText = availableSeeds.splice(index, 1)[0]; 

        activeTopics.push({
            id: `topic_${Date.now()}`, text: randomSeedText, creatorId: socket.id,
            createdAt: Date.now(), pageRankScore: 0.8, infectionRate: 0.3, netUtility: 0
        });
        socket.emit('seed_extracted', { text: randomSeedText, cost: 20 });
        runMathematicalEngine();
    });

    socket.on('place_bid', ({ topicId, bidAmount }) => {
        if (!activeAuctions.has(topicId)) {
            activeAuctions.set(topicId, { bids: [{ socketId: socket.id, amount: bidAmount }], endTime: Date.now() + AUCTION_DURATION, timer: setTimeout(() => resolveAuction(topicId), AUCTION_DURATION) });
        } else {
            activeAuctions.get(topicId).bids.push({ socketId: socket.id, amount: bidAmount });
        }
        io.emit('update_feed', getFeedPayload());
    });

    socket.on('send_message', ({ roomId, message }) => { socket.to(roomId).emit('receive_message', { senderId: socket.id, message }); });

    socket.on('inject_seed', (roomId) => {
        if (availableSeeds.length === 0) { socket.emit('system_error', "The Void is empty. Cannot inject."); return; }
        const index = Math.floor(Math.random() * availableSeeds.length);
        const randomSeed = availableSeeds.splice(index, 1)[0];
        io.to(roomId).emit('receive_message', { senderId: 'system', message: `LATENT CONCEPT INJECTED: "${randomSeed}"` });
    });

    socket.on('leave_chat', (roomId) => {
        socket.leave(roomId);
        socket.to(roomId).emit('initiate_consensus', roomId); 
        socket.emit('initiate_consensus', roomId);
        consensusRooms.set(roomId, { votes: [], totalVoters: 2 });
    });

    socket.on('submit_consensus', ({ roomId, expandedPerspective }) => {
        const room = consensusRooms.get(roomId);
        if (room) {
            room.votes.push(expandedPerspective);
            if (room.votes.length === room.totalVoters) {
                const positiveVotes = room.votes.filter(v => v === true).length;
                if (positiveVotes === 2) io.to(roomId).emit('consensus_result', { message: "Mutual consensus reached. Reward: +15 Tokens.", reward: 15 });
                else if (positiveVotes === 1) io.to(roomId).emit('consensus_result', { message: "Partial consensus. Reward: +5 Tokens.", reward: 5 });
                else io.to(roomId).emit('consensus_result', { message: "No impact registered. Reward: 0 Tokens.", reward: 0 });
                consensusRooms.delete(roomId);
            }
        }
    });

    socket.on('disconnect', () => {
        activeSessions.delete(socket.id);
        const index = activeTopics.findIndex(t => t.creatorId === socket.id);
        if (index !== -1) activeTopics.splice(index, 1);
        runMathematicalEngine();
    });
});

function resolveAuction(topicId) {
    const auction = activeAuctions.get(topicId);
    if (!auction) return;

    const topicIndex = activeTopics.findIndex(t => t.id === topicId);
    if (topicIndex === -1) return; 
    const topic = activeTopics[topicIndex];

    const sortedBids = auction.bids.sort((a, b) => b.amount - a.amount);
    const winner = sortedBids[0];
    const priceToPay = sortedBids.length > 1 ? sortedBids[1].amount : 0;

    const creatorSocket = io.sockets.sockets.get(topic.creatorId);
    const winnerSocket = io.sockets.sockets.get(winner.socketId);

    if (winnerSocket && creatorSocket) {
        const roomId = `room_${topicId}`;
        winnerSocket.join(roomId);
        creatorSocket.join(roomId);

        winnerSocket.emit('auction_won', { roomId, price: priceToPay, topicText: topic.text });
        creatorSocket.emit('chat_ready', { roomId, topicText: topic.text });

        sortedBids.slice(1).forEach(bid => {
            const loserSocket = io.sockets.sockets.get(bid.socketId);
            if (loserSocket) loserSocket.emit('auction_lost');
        });

        activeTopics.splice(topicIndex, 1);
    }
    
    activeAuctions.delete(topicId);
    runMathematicalEngine(); 
}

function runMathematicalEngine() {
    if (activeTopics.length === 0) { io.emit('update_feed', []); return; }
    const now = Date.now();
    activeTopics.forEach(topic => {
        if (topic.infectionRate > 0) topic.infectionRate = Math.max(0, topic.infectionRate - 0.005); 
        topic.pageRankScore = Math.max(0.1, Math.min(1.0, topic.pageRankScore + (Math.random() * 0.1 - 0.05)));
        const waitTimeSec = (now - topic.createdAt) / 1000;
        const R = Math.random();
        topic.netUtility = (ALPHA * topic.pageRankScore) + (BETA * R) + (GAMMA * waitTimeSec);
    });
    activeTopics.sort((a, b) => b.netUtility - a.netUtility);
    io.emit('update_feed', getFeedPayload());
}

setInterval(runMathematicalEngine, 2000);
server.listen(3001, () => console.log(`Pipeline operational on port 3001`));