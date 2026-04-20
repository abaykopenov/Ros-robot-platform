using UnityEngine;

/// <summary>
/// Simple grid and axis gizmos for LiDAR visualization (like RViz).
/// Attach to an empty GameObject in the scene.
/// </summary>
public class GridOverlay : MonoBehaviour
{
    [Header("Grid")]
    public float gridSize = 20f;
    public float cellSize = 1f;
    public Color gridColor = new Color(0.2f, 0.2f, 0.2f, 0.5f);

    [Header("Range Circles")]
    public bool showRangeCircles = true;
    public float[] ranges = { 2f, 4f, 6f, 8f, 10f };
    public Color rangeCircleColor = new Color(0.3f, 0.3f, 0.3f, 0.4f);

    [Header("Axes")]
    public bool showAxes = true;
    public float axisLength = 1f;

    private void OnDrawGizmos()
    {
        DrawGrid();
        if (showRangeCircles) DrawRangeCircles();
        if (showAxes) DrawAxes();
    }

    private void OnRenderObject()
    {
        // Also draw in play mode
        DrawGridGL();
    }

    private void DrawGrid()
    {
        Gizmos.color = gridColor;
        float half = gridSize / 2f;

        for (float x = -half; x <= half; x += cellSize)
        {
            Gizmos.DrawLine(new Vector3(x, 0, -half), new Vector3(x, 0, half));
            Gizmos.DrawLine(new Vector3(-half, 0, x), new Vector3(half, 0, x));
        }
    }

    private void DrawRangeCircles()
    {
        Gizmos.color = rangeCircleColor;
        foreach (float r in ranges)
        {
            int segments = 64;
            for (int i = 0; i < segments; i++)
            {
                float a1 = (float)i / segments * Mathf.PI * 2f;
                float a2 = (float)(i + 1) / segments * Mathf.PI * 2f;
                Gizmos.DrawLine(
                    new Vector3(Mathf.Cos(a1) * r, 0, Mathf.Sin(a1) * r),
                    new Vector3(Mathf.Cos(a2) * r, 0, Mathf.Sin(a2) * r)
                );
            }
        }
    }

    private void DrawAxes()
    {
        // Red = Unity X (ROS -Y = right)
        Gizmos.color = Color.red;
        Gizmos.DrawLine(Vector3.zero, Vector3.right * axisLength);

        // Green = Unity Y (ROS Z = up)
        Gizmos.color = Color.green;
        Gizmos.DrawLine(Vector3.zero, Vector3.up * axisLength);

        // Blue = Unity Z (ROS X = forward)
        Gizmos.color = Color.blue;
        Gizmos.DrawLine(Vector3.zero, Vector3.forward * axisLength);
    }

    private static Material _lineMat;
    private static Material LineMat
    {
        get
        {
            if (!_lineMat)
            {
                _lineMat = new Material(Shader.Find("Hidden/Internal-Colored"));
                _lineMat.hideFlags = HideFlags.HideAndDontSave;
                _lineMat.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
                _lineMat.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
                _lineMat.SetInt("_Cull", (int)UnityEngine.Rendering.CullMode.Off);
                _lineMat.SetInt("_ZWrite", 0);
            }
            return _lineMat;
        }
    }

    private void DrawGridGL()
    {
        LineMat.SetPass(0);
        GL.PushMatrix();
        GL.MultMatrix(transform.localToWorldMatrix);

        // Grid lines
        GL.Begin(GL.LINES);
        GL.Color(gridColor);
        float half = gridSize / 2f;
        for (float x = -half; x <= half; x += cellSize)
        {
            GL.Vertex3(x, 0, -half);
            GL.Vertex3(x, 0, half);
            GL.Vertex3(-half, 0, x);
            GL.Vertex3(half, 0, x);
        }
        GL.End();

        // Range circles
        if (showRangeCircles)
        {
            GL.Begin(GL.LINES);
            GL.Color(rangeCircleColor);
            foreach (float r in ranges)
            {
                int segs = 64;
                for (int i = 0; i < segs; i++)
                {
                    float a1 = (float)i / segs * Mathf.PI * 2f;
                    float a2 = (float)(i + 1) / segs * Mathf.PI * 2f;
                    GL.Vertex3(Mathf.Cos(a1) * r, 0, Mathf.Sin(a1) * r);
                    GL.Vertex3(Mathf.Cos(a2) * r, 0, Mathf.Sin(a2) * r);
                }
            }
            GL.End();
        }

        // Axes
        if (showAxes)
        {
            GL.Begin(GL.LINES);
            GL.Color(Color.red);
            GL.Vertex3(0, 0, 0); GL.Vertex3(axisLength, 0, 0);
            GL.Color(Color.green);
            GL.Vertex3(0, 0, 0); GL.Vertex3(0, axisLength, 0);
            GL.Color(Color.blue);
            GL.Vertex3(0, 0, 0); GL.Vertex3(0, 0, axisLength);
            GL.End();
        }

        GL.PopMatrix();
    }
}
