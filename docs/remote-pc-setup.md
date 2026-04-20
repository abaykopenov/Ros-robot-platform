# Настройка удалённого ПК (Windows + WSL2) для ROS

## Архитектура

```
┌─────────────────────────┐         WiFi          ┌──────────────────────────────┐
│     РОБОТ (Jetson)      │ ◄──────────────────► │     ПК (Windows + WSL2)       │
│                         │                       │                              │
│  roscore                │   /scan /odom /imu    │  SLAM (gmapping)             │
│  LiDAR                  │ ────────────────────► │  move_base (навигация)       │
│  Камера                 │                       │  rosbridge                   │
│  Моторы                 │   /cmd_vel            │  Next.js веб-UI              │
│  IMU/одометрия          │ ◄──────────────────── │  collision_avoidance         │
│                         │                       │                              │
│  CPU: ~20%              │                       │  Вся обработка здесь         │
│  RAM: ~2 ГБ             │                       │                              │
└─────────────────────────┘                       └──────────────────────────────┘
```

---

## Шаг 1: Установка WSL2 с Ubuntu 20.04 Focal Fossa

> [!CAUTION]
> **Обязательно Ubuntu 20.04 Focal Fossa!** ROS Noetic собран под библиотеки Focal (libboost 1.71, Python 3.8).
> На Ubuntu 22.04 Jammy пакеты ROS **не установятся** из-за несовместимых версий библиотек.
> Две WSL-дистрибуции живут параллельно и не мешают друг другу.

Откройте **PowerShell от администратора**:

```powershell
# Установить именно Ubuntu 20.04 Focal Fossa
wsl --install -d Ubuntu-20.04
```

После установки задайте логин/пароль. Входить через:

```powershell
# Всегда использовать 20.04 Focal для ROS
wsl -d Ubuntu-20.04
```

---

## Шаг 2: Настройка сети WSL2 (ВАЖНО!)

По умолчанию WSL2 использует NAT — робот не сможет достучаться обратно. 
Нужно включить **mirrored** режим.

### Windows 11 (22H2 и новее) — рекомендуется

Создайте файл `C:\Users\dtlab\.wslconfig`:

```ini
[wsl2]
networkingMode=mirrored
```

Затем перезапустите WSL:

```powershell
wsl --shutdown
wsl
```

Проверка — в WSL выполните:
```bash
ip addr show eth0
# Должен показать 192.168.0.144 (тот же IP что у Windows)
```

### Windows 10 — через проброс портов

Если mirrored недоступен, нужен проброс:

```powershell
# PowerShell (администратор)
# Узнать IP WSL:
wsl hostname -I

# Пробросить порт 11311 (ROS master)
netsh interface portproxy add v4tov4 listenport=11311 listenaddress=0.0.0.0 connectport=11311 connectaddress=<WSL_IP>
```

---

## Шаг 3: Установка ROS Noetic в WSL2

В терминале WSL2:

```bash
# Добавить репозиторий ROS
sudo sh -c 'echo "deb http://packages.ros.org/ros/ubuntu $(lsb_release -sc) main" > /etc/apt/sources.list.d/ros-latest.list'
sudo apt install curl -y
curl -s https://raw.githubusercontent.com/ros/rosdistro/master/ros.asc | sudo apt-key add -
sudo apt update

# Установить ROS Noetic (desktop — без GUI тяжеловесов)
sudo apt install -y ros-noetic-ros-base

# Установить нужные пакеты
sudo apt install -y \
  ros-noetic-rosbridge-suite \
  ros-noetic-gmapping \
  ros-noetic-move-base \
  ros-noetic-teb-local-planner \
  ros-noetic-map-server \
  ros-noetic-amcl \
  ros-noetic-dynamic-reconfigure \
  ros-noetic-tf2-ros \
  python3-pip

# Автозагрузка ROS
echo "source /opt/ros/noetic/setup.bash" >> ~/.bashrc
source ~/.bashrc
```

---

## Шаг 4: Установка Node.js (для веб-интерфейса)

```bash
# Установить Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs

# Проверить
node --version  # v18.x
npm --version   # 9.x+
```

---

## Шаг 5: Клонировать проект

```bash
# В WSL2
cd ~
git clone <URL_вашего_репозитория> ros-robot-platform
# Или скопировать с робота:
scp -r wheeltec@192.168.0.131:~/ros/ros-robot-platform ~/ros-robot-platform

# Установить зависимости веб-UI
cd ~/ros-robot-platform/ros-robot-control
npm install --legacy-peer-deps
```

---

## Шаг 6: Проверка связи

```bash
# Пинг робота
ping 192.168.0.131

# Проверить ROS-топики робота
export ROS_MASTER_URI=http://192.168.0.131:11311
export ROS_IP=192.168.0.144
rostopic list
```

Если `rostopic list` показывает топики — всё работает! 🎉

---

## Шаг 7: Запуск

### На роботе:
```bash
cd ~/ros/ros-robot-platform
./start-jetson.sh remote
```

### На ПК (WSL2):
```bash
cd ~/ros-robot-platform
./scripts/start-remote-pc.sh slam 192.168.0.131
```

### Открыть в браузере Windows:
```
http://localhost:3000
```

---

## Устранение неполадок

### `rostopic list` не показывает топики

1. Проверьте firewall на роботе:
   ```bash
   # На роботе
   sudo ufw allow 11311
   sudo ufw allow 9090
   sudo ufw allow 8080
   ```

2. Проверьте, что `ROS_IP` правильный на обоих машинах

3. В WSL2 mirrored — убедитесь, что `.wslconfig` создан правильно

### SLAM работает медленно по WiFi

Проверьте задержку:
```bash
rostopic delay /scan
# Должно быть < 20ms
```

Если > 50ms — попробуйте Ethernet (подключить робота кабелем).

### Камера не показывает

Камера стримится через `web_video_server` на роботе (порт 8080). Веб-UI автоматически подключится к `http://<ROBOT_IP>:8080`.

Если не работает:
```bash
# В браузере Windows проверьте:
http://192.168.0.131:8080/stream?topic=/camera/color/image_raw&type=mjpeg
```
