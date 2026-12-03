from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import os, uuid

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# in-memory store for demo (replace with your real DB)
photos = []

@app.route("/api/photos", methods=["GET"])
def get_photos():
    return jsonify(photos)

@app.route("/api/photos", methods=["POST"])
def upload_photo():
    file = request.files.get("photo")
    caption = request.form.get("caption", "")
    lat = float(request.form.get("lat", 0))
    lng = float(request.form.get("lng", 0))

    if not file:
        return "No photo", 400

    filename = f"{uuid.uuid4().hex}_{file.filename}"
    filepath = os.path.join(UPLOAD_FOLDER, filename)
    file.save(filepath)

    photo = {
        "id": len(photos) + 1,
        "url": f"/uploads/{filename}",
        "caption": caption,
        "lat": lat,
        "lng": lng,
    }
    photos.append(photo)
    return jsonify(photo), 201

@app.route("/uploads/<path:filename>")
def uploaded_file(filename):
    return send_from_directory(UPLOAD_FOLDER, filename)

if __name__ == "__main__":
    app.run(port=5000, debug=True)
