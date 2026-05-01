import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import './App.css';

const socket = io('http://localhost:3001');

const TimerBar = ({ endTime }) => {
  const [progress, setProgress] = useState(100);
  useEffect(() => {
    if (!endTime) return;
    const update = () => {
      const remaining = endTime - Date.now();
      if (isNaN(remaining) || remaining <= 0) setProgress(0);
      else setProgress((remaining / 10000) * 100); // Updated to 10000ms (10 seconds)
    };
    const int = setInterval(update, 50);
    return () => clearInterval(int);
  }, [endTime]);
  return (
    <div className="timer-track"><div className="timer-fill" style={{ width: `${Math.max(0, progress || 0)}%` }}></div></div>
  );
};

function App() {
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [myId, setMyId] = useState(null); 
  const [topics, setTopics] = useState([]); 
  const [topicInput, setTopicInput] = useState('');
  const [tokens, setTokens] = useState(100); 

  const [biddingOn, setBiddingOn] = useState(null); 
  const [draftBid, setDraftBid] = useState('');
  const [sysNote, setSysNote] = useState(''); 
  const [submittedBids, setSubmittedBids] = useState(new Set());

  const [activeChat, setActiveChat] = useState(null); 
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [consensusState, setConsensusState] = useState(null); 

  const flashNote = (msg) => {
      setSysNote(msg);
      setTimeout(() => setSysNote(''), 5000);
  };

  useEffect(() => {
    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);
    
    socket.on('connected_config', ({ myId }) => setMyId(myId));

    // Displays the deduplication / NLP rejection errors visually
    socket.on('system_error', (msg) => flashNote(`⚠️ ${msg}`));

    const onUpdateFeed = (payload) => {
      if (!payload) return;
      setTopics(Array.isArray(payload) ? payload : (payload.topics || []));
    };

    const onSeedExtracted = ({ text, cost }) => {
      setTokens(prev => prev - cost);
      flashNote(`KNOWLEDGE EXTRACTED: "${text}". Broadcasting to graph.`);
    };

    const onAuctionWon = ({ roomId, price, topicText }) => {
      setTokens(prev => prev - (price || 0));
      setActiveChat({ roomId, topicText });
      setMessages([{ sender: 'system', text: `Connection established. Paid ${price || 0} tokens.` }]);
      setBiddingOn(null);
      setSubmittedBids(new Set()); 
    };
    
    const onAuctionLost = () => { 
        flashNote("Bid failed. Another node was victorious."); 
        setBiddingOn(null); 
        setSubmittedBids(new Set()); 
    };
    
    const onChatReady = ({ roomId, topicText }) => {
      setActiveChat({ roomId, topicText });
      setMessages([{ sender: 'system', text: `A node connected to your topic.` }]);
    };
    
    const onReceiveMessage = ({ senderId, message }) => {
      setMessages(prev => [...prev, { sender: senderId === 'system' ? 'system' : 'them', text: message }]);
    };
    
    const onInitiateConsensus = (roomId) => {
      setActiveChat(null);
      setMessages([]);
      setConsensusState({ roomId });
    };

    const onConsensusResult = ({ message, reward }) => {
        setTokens(prev => prev + reward);
        setConsensusState(null);
        flashNote(`CONSENSUS: ${message}`);
    };

    socket.on('connect', onConnect); socket.on('disconnect', onDisconnect);
    socket.on('update_feed', onUpdateFeed); socket.on('seed_extracted', onSeedExtracted);
    socket.on('auction_won', onAuctionWon); socket.on('auction_lost', onAuctionLost);
    socket.on('chat_ready', onChatReady); socket.on('receive_message', onReceiveMessage);
    socket.on('initiate_consensus', onInitiateConsensus); socket.on('consensus_result', onConsensusResult);

    return () => { 
        socket.off('connect', onConnect); socket.off('disconnect', onDisconnect);
        socket.off('update_feed', onUpdateFeed); socket.off('seed_extracted', onSeedExtracted);
        socket.off('auction_won', onAuctionWon); socket.off('auction_lost', onAuctionLost);
        socket.off('chat_ready', onChatReady); socket.off('receive_message', onReceiveMessage);
        socket.off('initiate_consensus', onInitiateConsensus); socket.off('consensus_result', onConsensusResult);
        socket.off('system_error');
    };
  }, []);

  const handleCreateTopic = (e) => {
    e.preventDefault();
    if (topicInput.trim()) { socket.emit('create_topic', topicInput); setTopicInput(''); }
  };

  const confirmStandardBid = (topicId) => {
    const bidAmount = parseInt(draftBid);
    if (!isNaN(bidAmount) && bidAmount >= 0 && bidAmount <= tokens) {
      socket.emit('place_bid', { topicId, bidAmount });
      setBiddingOn(null); 
      setSubmittedBids(prev => new Set(prev).add(topicId)); 
    } else flashNote("Invalid bid amount.");
  };

  const extractSeed = () => {
      if (tokens >= 20) { socket.emit('extract_seed'); } 
      else { flashNote("Insufficient tokens. Flat-rate cost is 20."); }
  };

  const injectMidChatSeed = () => {
      if (tokens >= 5) { socket.emit('inject_seed', activeChat.roomId); setTokens(prev => prev - 5); } 
      else flashNote("Insufficient tokens.");
  };

  const leaveChat = () => { socket.emit('leave_chat', activeChat?.roomId); };

  const submitVote = (vote) => {
      socket.emit('submit_consensus', { roomId: consensusState.roomId, expandedPerspective: vote });
      setConsensusState({ ...consensusState, voted: true });
  };

  if (consensusState) {
      return (
          <div className="container">
              <div className="consensus-screen">
                  <h2>[ CONNECTION SEVERED ]</h2>
                  <p>Consensus Formation Protocol Initiated.</p>
                  <div className="question-box">
                      <h3>Did this interaction expand your perspective?</h3>
                      {consensusState.voted ? (
                          <p className="awaiting-label">Awaiting other node's evaluation...</p>
                      ) : (
                          <div className="vote-buttons">
                              <button className="vote-btn yes" onClick={() => submitVote(true)}>YES</button>
                              <button className="vote-btn no" onClick={() => submitVote(false)}>NO</button>
                          </div>
                      )}
                  </div>
              </div>
          </div>
      );
  }

  if (activeChat) {
    return (
      <div className="container">
        <header className="header">
          <h1>THE VOID // CHANNEL</h1>
          <div className="status-panel">
            <span className="economy">Tokens: {tokens}</span>
            <button onClick={leaveChat} className="leave-btn">Sever</button>
          </div>
        </header>
        {sysNote && <div className="sys-note">{sysNote}</div>}
        <div className="chat-interface">
          <div className="chat-topic-banner"> {'>'} {activeChat.topicText || 'Unknown Concept'}</div>
          <button className="inject-btn" onClick={injectMidChatSeed}>Inject Latent Concept (-5 Tokens)</button>
          
          <div className="message-log">
            {messages.map((msg, i) => (
              <div key={i} className={`message ${msg.sender}`}>
                {msg.sender === 'system' ? `[SYS] ${msg.text}` : `> ${msg.text}`}
              </div>
            ))}
          </div>
          
          <form onSubmit={(e) => {
            e.preventDefault();
            if (chatInput.trim()) {
              socket.emit('send_message', { roomId: activeChat.roomId, message: chatInput });
              setMessages(prev => [...prev, { sender: 'me', text: chatInput }]);
              setChatInput('');
            }
          }} className="input-group chat-input-group">
            <input type="text" value={chatInput} onChange={(e) => setChatInput(e.target.value)} className="topic-input" />
            <button type="submit" className="submit-btn">Send</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <header className="header">
        <h1>THE VOID</h1>
        <div className="status-panel">
          <span className={`indicator ${isConnected ? 'online' : 'offline'}`}></span>
          <span className="economy">Tokens: {tokens}</span>
        </div>
      </header>
      
      {sysNote && <div className="sys-note">{sysNote}</div>}

      <main className="feed-container">
        <form onSubmit={handleCreateTopic} className="input-group">
          <input type="text" placeholder="Inject concept..." value={topicInput} onChange={(e) => setTopicInput(e.target.value)} className="topic-input"/>
          <button type="submit" className="submit-btn">Transmit</button>
        </form>

        <div className="discovery-card">
            <h3 className="topic-title">[ FLAT-RATE KNOWLEDGE EXTRACTION ]</h3>
            <p className="discovery-desc">Instantly pull a profound topic from the latent graph.</p>
            <button className="discovery-btn" onClick={extractSeed}>Extract Seed (-20 Tokens)</button>
        </div>

        <div className="topic-list">
          {topics.map((topic) => (
            /* NOTE THE DYNAMIC CLASSNAME HERE FOR HIGHLIGHTING */
            <div key={topic?.id || Math.random()} className={`topic-card ${topic?.auctionEndTime ? 'highlighted-auction' : ''}`}>
              <h3 className="topic-title">{topic?.text || 'Corrupted Node'}</h3>
              <div className="topic-metrics">
                <span className="metric">PageRank: {Number(topic?.pageRankScore || 0).toFixed(3)}</span>
                <span className="metric">Contagion: {Number(topic?.infectionRate || 0).toFixed(2)}</span>
              </div>
              
              {topic?.creatorId === myId ? (
                <div className="host-label">Broadcasting... Awaiting connection.</div>
              ) : topic?.auctionEndTime ? (
                <div className="auction-active">
                   <span className="auction-label">AUCTION IN PROGRESS...</span>
                   <TimerBar endTime={topic.auctionEndTime} />
                   
                   {submittedBids.has(topic.id) ? (
                        <div className="host-label">Bid secured. Awaiting resolution.</div>
                   ) : (
                        <div className="bid-box">
                            <input type="number" placeholder="Tokens" value={draftBid} onChange={(e) => setDraftBid(e.target.value)} min="0" max={tokens} />
                            <button className="confirm-btn" onClick={() => confirmStandardBid(topic.id)}>Join Auction</button>
                        </div>
                   )}
                </div>
              ) : biddingOn === topic?.id ? (
                <div className="bid-box">
                    <input type="number" placeholder="Tokens" value={draftBid} onChange={(e) => setDraftBid(e.target.value)} min="0" max={tokens} />
                    <button className="confirm-btn" onClick={() => confirmStandardBid(topic.id)}>Initiate Bid</button>
                    <button className="cancel-btn" onClick={() => setBiddingOn(null)}>Cancel</button>
                </div>
              ) : (
                <button className="join-btn" onClick={() => { setBiddingOn(topic?.id); setDraftBid(''); }}>
                  Initiate Connection Bid
                </button>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export default App;