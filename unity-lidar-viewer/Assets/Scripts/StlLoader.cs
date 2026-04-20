using UnityEngine;
using System.IO;

/// <summary>
/// Loads binary STL files at runtime and converts them to Unity Mesh objects.
/// </summary>
public static class StlLoader
{
    /// <summary>
    /// Load a binary STL file and return a Mesh.
    /// </summary>
    public static Mesh LoadStl(string path)
    {
        if (!File.Exists(path))
        {
            Debug.LogWarning($"[StlLoader] File not found: {path}");
            return null;
        }

        byte[] data = File.ReadAllBytes(path);
        if (data.Length < 84)
        {
            Debug.LogWarning($"[StlLoader] File too small: {path}");
            return null;
        }

        // Binary STL: 80 byte header, then uint32 numTriangles
        uint numTriangles = System.BitConverter.ToUInt32(data, 80);
        
        // Each triangle: 12 bytes normal + 36 bytes (3 verts * 3 floats) + 2 bytes attr = 50 bytes
        int expectedSize = 84 + (int)numTriangles * 50;
        if (data.Length < expectedSize)
        {
            Debug.LogWarning($"[StlLoader] File size mismatch. Expected {expectedSize}, got {data.Length}");
            return null;
        }

        Vector3[] vertices = new Vector3[numTriangles * 3];
        Vector3[] normals = new Vector3[numTriangles * 3];
        int[] triangles = new int[numTriangles * 3];

        int offset = 84;
        for (int i = 0; i < numTriangles; i++)
        {
            // Normal (STL: x,y,z → Unity: -y, z, x for ROS convention)
            float nx = System.BitConverter.ToSingle(data, offset);
            float ny = System.BitConverter.ToSingle(data, offset + 4);
            float nz = System.BitConverter.ToSingle(data, offset + 8);
            Vector3 normal = new Vector3(-ny, nz, nx);
            offset += 12;

            // 3 vertices
            for (int v = 0; v < 3; v++)
            {
                float vx = System.BitConverter.ToSingle(data, offset);
                float vy = System.BitConverter.ToSingle(data, offset + 4);
                float vz = System.BitConverter.ToSingle(data, offset + 8);
                
                // STL (ROS convention) → Unity: x=-y, y=z, z=x
                vertices[i * 3 + v] = new Vector3(-vy, vz, vx);
                normals[i * 3 + v] = normal;
                offset += 12;
            }

            // Triangle indices (reverse winding for coordinate flip)
            triangles[i * 3 + 0] = i * 3 + 0;
            triangles[i * 3 + 1] = i * 3 + 2;
            triangles[i * 3 + 2] = i * 3 + 1;

            offset += 2; // attribute byte count
        }

        Mesh mesh = new Mesh();
        if (vertices.Length > 65535)
            mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
        
        mesh.vertices = vertices;
        mesh.normals = normals;
        mesh.triangles = triangles;
        mesh.RecalculateBounds();

        Debug.Log($"[StlLoader] Loaded {path}: {numTriangles} triangles");
        return mesh;
    }
}
