function runAgent() {
  const resultBox = document.getElementById("resultBox");
  const errorText = document.getElementById("errorText");

  resultBox.style.display = "block";
  errorText.innerText = "";

  fetch("http://localhost:8000/api", {
    method: "POST"
  })
    .then(res => res.json())
    .then(data => {
      errorText.style.color = "green";
      errorText.innerText = "✅ Success: " + JSON.stringify(data);
    })
    .catch(err => {
      errorText.style.color = "red";
      errorText.innerText =
        "❌ Error: Failed to fetch\nMake sure the backend is running at http://localhost:8000";
    });
}