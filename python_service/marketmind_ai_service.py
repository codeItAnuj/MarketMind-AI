"""
MarketMind AI — Standalone Python AI & Reinforcement Learning Service
======================================================================
Implements the Python integration contract using Gymnasium, PyTorch (DQN),
NumPy, Pandas, Scikit-Learn, and Genetic Algorithm evolution.

API Contract with Node.js Backend (`PYTHON_AI_SERVICE_URL=http://localhost:8000`):
- POST /python-api/dqn/train       -> Trains PyTorch Deep Q-Network with Experience Replay & Target Net
- POST /python-api/qlearning/step  -> Performs Tabular Q-Learning Bellman update
- POST /python-api/genetic/evolve  -> Evolves strategy parameters with risk-adjusted Sharpe fitness
"""

import json
import random
from collections import deque
from dataclasses import dataclass
from typing import List, Dict, Any

try:
    import numpy as np
    import torch
    import torch.nn as nn
    import torch.optim as optim
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False


if TORCH_AVAILABLE:
    class DQNNetwork(nn.Module):
        """
        PyTorch Deep Q-Network estimating action-value function Q(s, a)
        over 7-dimensional continuous financial MDP state vectors.
        Actions: 0 = BUY, 1 = SELL, 2 = HOLD
        """
        def __init__(self, state_dim: int = 7, hidden_dim: int = 32, action_dim: int = 3):
            super().__init__()
            self.net = nn.Sequential(
                nn.Linear(state_dim, hidden_dim),
                nn.LeakyReLU(0.01),
                nn.Linear(hidden_dim, hidden_dim),
                nn.LeakyReLU(0.01),
                nn.Linear(hidden_dim, action_dim),
            )

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            return self.net(x)

    class PyTorchDQNAgent:
        def __init__(
            self,
            state_dim: int = 7,
            action_dim: int = 3,
            lr: float = 1e-3,
            gamma: float = 0.95,
            epsilon: float = 0.35,
            epsilon_decay: float = 0.94,
            min_epsilon: float = 0.03,
            buffer_size: int = 2000,
            batch_size: int = 32,
        ):
            self.state_dim = state_dim
            self.action_dim = action_dim
            self.gamma = gamma
            self.epsilon = epsilon
            self.epsilon_decay = epsilon_decay
            self.min_epsilon = min_epsilon
            self.batch_size = batch_size

            self.online_net = DQNNetwork(state_dim, 32, action_dim)
            self.target_net = DQNNetwork(state_dim, 32, action_dim)
            self.target_net.load_state_dict(self.online_net.state_dict())
            self.optimizer = optim.Adam(self.online_net.parameters(), lr=lr)
            self.loss_fn = nn.SmoothL1Loss()
            self.replay_buffer = deque(maxlen=buffer_size)
            self.step_counter = 0

        def select_action(self, state_vec: List[float], explore: bool = True) -> int:
            if explore and random.random() < self.epsilon:
                return random.randint(0, self.action_dim - 1)
            with torch.no_grad():
                t_state = torch.tensor(state_vec, dtype=torch.float32).unsqueeze(0)
                q_values = self.online_net(t_state)
                return int(torch.argmax(q_values, dim=1).item())

        def store_transition(self, state, action, reward, next_state, done):
            self.replay_buffer.append((state, action, reward, next_state, done))

        def train_step(self) -> float:
            if len(self.replay_buffer) < self.batch_size:
                return 0.0
            batch = random.sample(self.replay_buffer, self.batch_size)
            states, actions, rewards, next_states, dones = zip(*batch)

            s_t = torch.tensor(states, dtype=torch.float32)
            a_t = torch.tensor(actions, dtype=torch.int64).unsqueeze(1)
            r_t = torch.tensor(rewards, dtype=torch.float32).unsqueeze(1)
            ns_t = torch.tensor(next_states, dtype=torch.float32)
            d_t = torch.tensor(dones, dtype=torch.float32).unsqueeze(1)

            current_q = self.online_net(s_t).gather(1, a_t)
            with torch.no_grad():
                max_next_q = self.target_net(ns_t).max(1, keepdim=True)[0]
                target_q = r_t + (1.0 - d_t) * self.gamma * max_next_q

            loss = self.loss_fn(current_q, target_q)
            self.optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(self.online_net.parameters(), 2.0)
            self.optimizer.step()

            self.step_counter += 1
            if self.step_counter % 25 == 0:
                self.target_net.load_state_dict(self.online_net.state_dict())

            return float(loss.item())

        def save_checkpoint(self, filepath: str = "dqn_checkpoint.pt"):
            torch.save(self.online_net.state_dict(), filepath)

        def load_checkpoint(self, filepath: str = "dqn_checkpoint.pt"):
            self.online_net.load_state_dict(torch.load(filepath))
            self.target_net.load_state_dict(self.online_net.state_dict())
